// Everything that must outlive the planet panel. DSH unmounts the `main` panel on every switch,
// so the engine, the selection, the debug state and the timers live here, created once in apply().
import { indexOf, resolveSelection, sameSelection } from "./lookup.js";
import { archiveRefusal, checkProjectName, checkSessionTitle, errorText, folderName, islandIdOf, projectIslands } from "./dshActions.js";
import { checkName, nameInfo, normalizeNamePool } from "../shared/names.js";
import { PRESETS } from "../shared/styles.js";
import {
  MAX_OPEN, cascadeRect, clampRect, closeWin, focusWin, minimizeWin, nextInCycle, openWin, placeWin, readGeometry, rememberGeometry,
  toggleAllMin, toggleMaxWin, topWin,
} from "./chatWindows.js";
import { searchOutcome, searchQuery } from "./contentSearch.js";
import { reportCrash } from "./blueprintSync.js";
import { planetSettings, setPlanetSettings } from "./settings.js";
import {
  deleteBuilding, handleBuildEngineEvent, rotateActive, selectBuildModel, setInteractMode,
} from "./buildActions.js";
import { goPlanet, planetFor } from "./planetSwitch.js";

// eslint-disable-next-line no-undef
export const CLIENT_BUILD = typeof __BUILD_ID__ === "string" ? __BUILD_ID__ : "dev";
export const PANEL_ID = "dsh-planet";

const SLOT_KEY = "dsh-planet:slots:v1";
const NAMES_KEY = "dsh-planet:names:v2"; // sessionId -> name (docs/M3a-game.md section 2)
const NAME_POOL_KEY = "dsh-planet:namePool:v1"; // { label, names: string[] } | null (player-uploaded custom name pool)
const FREE_KEY = "dsh-planet:freeAgents:v1"; // subagent sessionId -> stable 大肥鱼 number (1, 2, 3...)
const DIRS_KEY = "dsh-planet:dirs:v1"; // islandId -> [x,y,z] (M3b section 8.3)
const STYLE_KEY = "dsh-planet:islandStyle:v1"; // islandId -> the player makeover of an island (M3b section 4)
const GROWTH_KEY = "dsh-planet:islandGrowth:v1"; // islandId -> how the island develops (M3b section 13)
const SIZE_KEY = "dsh-planet:projectSize:v1"; // islandId -> { files, source } last counted (island size, M3b section 13)
const HISTORY_KEY = "dsh-planet:historyTotals:v1"; // sessionId -> { turns, tools, files, outTokens } the host folded (counts only, never content)
const DAY_KEY = "dsh-planet:daymode:v1";
const WINDOWS_KEY = "dsh-planet:chatWindows:v1"; // sessionId -> { x, y, w, h } of its conversation window (never content)
const CHAT_LIMIT_KEY = "dsh-planet:chatLimit:v1"; // how many conversation windows at once (1–4; console: __dshPlanet.chatLimit)
const DEBUG_KEY = "dsh-planet:debug:v1"; // sessionStorage: survives hot reloads, not restarts
const DAY_MODES = ["auto", "day", "night"];
const REPORT_URL = "/api/dsh-planet/probe/report";
const COMMAND_URL = "/api/dsh-planet/probe/command";
// character packs and animation sets (docs/M2-character-packs.md §4)
const PACKS_URL = "/api/dsh-planet/packs";
const PACK_KEY = "dsh-planet:pack:v1";
const ANIMS_KEY = "dsh-planet:anims:v1";
/** The model people wear until the user picks one (the user's own character). */
const DEFAULT_PACK = "whale-maid";
const BUILTIN_PACK = { id: "chibi", name: "Q 版小人", kind: "builtin", source: "builtin", preview: null };
/** The moves people make until the user picks a set: tuned on the default model (falls back to 默认 when not offered). */
const DEFAULT_ANIMS = "maid";
const BUILTIN_ANIMS = { id: "default", name: "默认", kind: "builtin", source: "builtin" };

function storage(area) {
  try { return area === "session" ? window.sessionStorage : window.localStorage; } catch { return null; }
}
export function readStored(key, fallback, area = "local") {
  try {
    const raw = storage(area)?.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch { return fallback; }
}
export function writeStored(key, value, area = "local") {
  try { storage(area)?.setItem(key, JSON.stringify(value)); } catch { /* private mode, quota */ }
}

const msg = (err) => String(err?.message ?? err);
const answerKey = (it) => `${it.sessionId}|${it.kind}|${it.toolName ?? ""}|${it.reason ?? ""}`;

export function createRuntime({ ctx, loadChunk }) {
  const listeners = new Set();
  let version = 0;
  const EMIT_BURST = 25;
  const storm = { at: 0, n: 0, later: false, reported: false };
  let enginePromise = null;
  let slotMemory = null;
  let dirMemory = null;
  let freeAgentMemory = null;
  let loops = null;
  let packsPromise = null;
  let packToken = 0, animsToken = 0;
  const animsCache = new Map(); // anims id → anims.json (until the list is fetched again)
  const debug = {
    loadedAt: Date.now(), mounts: 0, unmounts: 0, events: [], errors: [], refresh: null, bench: null,
    invariants: null, answers: [], commands: [], reports: 0, lastReportAt: null, turned: null,
  };

  /**
   * Release a session reference only after React has stopped rendering it: SessionProvider throws
   * on a released reference ("Session reference is not active").
   */
  const releaseLater = (ref) => setTimeout(() => {
    try { ref?.release?.(); } catch (err) { rt.fail("chat-release", err); }
  }, 400);
  /** Focus stamps for the conversation windows: the time, but never the same twice. */
  let lastStamp = 0;
  const stamp = () => (lastStamp = Math.max(Date.now(), lastStamp + 1));
  /** a camera move that already went to its planet (rt.call): it does not switch again */
  let hopping = false;

  const rt = {
    ctx,
    engine: null,
    world: null,
    attached: false,
    mounted: false,
    selection: null,
    chunk: { state: "idle" },
    dayMode: DAY_MODES.includes(readStored(DAY_KEY, "auto")) ? readStored(DAY_KEY, "auto") : "auto",
    debugOpen: readStored(DEBUG_KEY, false, "session") === true,
    inboxCollapsed: false,
    drawerOpen: false,
    answers: new Map(),
    chipCursor: {},
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
    summaries: {},
    pulse: "off",
    debug,
    /** What the host offers: the built-in code pack / moves always, plus pack folders. */
    packs: { state: "idle", models: [BUILTIN_PACK], anims: [BUILTIN_ANIMS], errors: [] },
    /**
     * The chosen model and moves (remembered), what is on screen now, and the state of a switch:
     * state "idle" | "loading" | "error" (error: the message, shown for a while).
     */
    look: {
      pack: typeof readStored(PACK_KEY, DEFAULT_PACK) === "string" ? readStored(PACK_KEY, DEFAULT_PACK) : DEFAULT_PACK,
      anims: typeof readStored(ANIMS_KEY, DEFAULT_ANIMS) === "string" ? readStored(ANIMS_KEY, DEFAULT_ANIMS) : DEFAULT_ANIMS,
      shownPack: "chibi", shownAnims: "default",
      packState: "idle", animsState: "idle", error: null, errorAt: 0,
    },

    subscribe(l) { listeners.add(l); return () => listeners.delete(l); },
    version: () => version,
    /**
     * Something changed: every subscribed component re-renders (synchronously: useSyncExternalStore).
     * More than EMIT_BURST emits within one frame means something re-renders the page in a loop
     * (React gives up with error #185 and the page is gone): the rest of the frame's emits become
     * one in the next frame, and where they came from goes to the debug log / probe report.
     */
    emit() {
      const now = performance.now();
      if (now - storm.at > 16) { storm.at = now; storm.n = 0; }
      if (++storm.n > EMIT_BURST) {
        if (!storm.later) {
          storm.later = true;
          if (!storm.reported) { storm.reported = true; rt.fail("emit-storm", new Error(`> ${EMIT_BURST} updates in one frame`).stack?.split("\n").slice(1, 9).join(" | ") ?? "emit storm"); }
          const next = () => { storm.later = false; storm.at = performance.now(); storm.n = 0; rt.emit(); };
          if (typeof requestAnimationFrame === "function") requestAnimationFrame(next); else setTimeout(next, 16);
        }
        return;
      }
      version++;
      for (const l of [...listeners]) l();
    },

    log(type, extra) {
      debug.events.push({ type, at: Date.now(), ...extra });
      if (debug.events.length > 60) debug.events.splice(0, debug.events.length - 60);
    },
    fail(where, err) {
      debug.errors.push({ where, message: msg(err), at: Date.now() });
      if (debug.errors.length > 20) debug.errors.shift();
    },
    /**
     * The page threw (Crash.jsx PageGuard caught it): keep what went wrong — message, stack, which
     * component, what the world looked like — in the probe report (field crash) and localStorage.
     */
    crash(err, componentStack, ui = null) {
      rt.fail("page", err);
      rt.blueprintCrash(Date.now());
      const w = rt.world;
      debug.crash = {
        at: Date.now(), count: (debug.crash?.count ?? 0) + 1, message: msg(err),
        stack: String(err?.stack ?? "").slice(0, 2500), componentStack: String(componentStack ?? "").slice(0, 2500),
        world: w ? { islands: w.islands?.length, people: w.people?.length, subs: w.people?.filter((p) => p.sub).length, inbox: w.inbox?.length } : null,
        chats: rt.chats.length, selection: rt.selection?.kind ?? null, ui,
        recent: debug.events.slice(-12).map((e) => e.type), errors: debug.errors.slice(-5).map((e) => `${e.where}: ${String(e.message).slice(0, 80)}`),
      };
      try { localStorage.setItem("dsh-planet:lastCrash:v1", JSON.stringify(debug.crash)); } catch { /* private mode */ }
      rt.report(true);
    },
    crashText() {
      const c = debug.crash;
      return c ? `dsh-planet ${CLIENT_BUILD} 星球出错 ×${c.count}
${c.message}

${c.stack}

components:${c.componentStack}` : "";
    },
    // ---------- island blueprints (docs/blueprint-api.md §版本与 DSH 工具) ----------
    /** island id → how its blueprint went on the planet: { rev, ok, at, errors, warnings, loading, error? } */
    bpStatus: {},
    bpReported: new Set(),
    /** The engine built (or failed to build) an island with its blueprint. A failure goes back to the host at once. */
    blueprintEvent(e) {
      if (typeof e.id !== "string") return;
      rt.bpStatus = { ...rt.bpStatus, [e.id]: { rev: e.rev, ok: e.ok !== false, at: e.at ?? Date.now(), errors: e.errors ?? [], warnings: e.warnings ?? [], loading: e.loading ?? 0, error: e.error ?? null } };
      if (e.ok === false) rt.reportBlueprint(e.id, e.rev, "build");
      rt.emit();
    },
    /**
     * The page crashed: a blueprint applied in the last minute is the likely cause. The host checks
     * that the rev is still current and young, marks it bad and goes back to the last good one.
     */
    blueprintCrash(now) {
      for (const [id, st] of Object.entries(rt.bpStatus)) if (st.ok && now - st.at <= 60_000) rt.reportBlueprint(id, st.rev, "crash");
    },
    reportBlueprint(id, rev, why) {
      const k = `${id}|${rev}`;
      if (rt.bpReported.has(k)) return;
      rt.bpReported.add(k);
      rt.log("blueprint-bad", { why, rev });
      reportCrash(id, rev).then((ok) => rt.log("blueprint-bad-sent", { ok })).catch(() => {});
    },
    /** Take back an island's last blueprint change (the host keeps every version). */
    async undoBlueprint(id) {
      if (rt.bpTimers?.[id]) {
        clearTimeout(rt.bpTimers[id]);
        delete rt.bpTimers[id];
        if (rt.bpLocal?.[id]) {
          const next = { ...rt.bpLocal };
          delete next[id];
          rt.bpLocal = next;
          rt.emit();
          return { ok: true };
        }
      }
      try {
        const res = await fetch("/api/dsh-planet/blueprints/undo", {
          method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: id }),
        });
        if (!res.ok) throw new Error(`宿主没接受（HTTP ${res.status}）`);
        if (rt.bpLocal?.[id]) {
          const next = { ...rt.bpLocal };
          delete next[id];
          rt.bpLocal = next;
        }
        rt.log("blueprint-undo");
        rt.blueprintPoke?.();
        rt.emit();
        return { ok: true };
      } catch (err) {
        rt.fail("blueprint-undo", err);
        return { ok: false, error: msg(err) };
      }
    },

    /**
     * Call an engine method if the engine is loaded; never throws. A camera move to something on
     * another planet (a plugin's, docs/mod-api.md 「多星球」) goes there first (planetSwitch.js).
     */
    call(name, ...args) {
      const to = hopping ? null : planetFor(rt.world, name, args);
      if (to) {
        return goPlanet(rt, to, () => {
          hopping = true;
          try { rt.call(name, ...args); } finally { hopping = false; }
        });
      }
      const e = rt.engine;
      if (!e || typeof e[name] !== "function") return null;
      try { return e[name](...args); } catch (err) { rt.fail(`engine.${name}`, err); return null; }
    },

    // ---------- the three.js chunk ----------
    loadEngine() {
      if (enginePromise) return enginePromise;
      const t0 = performance.now();
      rt.chunk = { state: "loading", at: Date.now() };
      rt.emit();
      enginePromise = Promise.resolve().then(loadChunk).then((mod) => {
        const t1 = performance.now();
        const engine = mod.createPlanet({
          onSelect: (sel) => rt.select(sel ?? null),
          onEvent: (e) => {
            rt.log(`engine:${e?.type ?? "?"}`);
            if (e?.type === "blueprint") rt.blueprintEvent(e);
            else if (e?.type?.startsWith("build-")) handleBuildEngineEvent(rt, e);
          },
        });
        rt.engine = engine;
        rt.chunk = {
          state: "ready", loadMs: Math.round(t1 - t0), createMs: Math.round(performance.now() - t1),
          buildId: mod.BUILD_ID ?? null, matches: mod.BUILD_ID === CLIENT_BUILD,
        };
        rt.call("setDayMode", rt.dayMode);
        rt.call("setFreeCamera", Boolean(rt.settings?.freeCamera));
        rt.log("chunk-ready", { buildId: rt.chunk.buildId });
        rt.emit();
        rt.initLook();
        return engine;
      }, (err) => {
        rt.chunk = { state: "error", error: msg(err) };
        enginePromise = null;
        rt.fail("chunk", err);
        rt.emit();
        throw err;
      });
      return enginePromise;
    },
    attach(el) {
      if (!rt.engine || !el) return;
      rt.call("attach", el);
      rt.attached = true;
      if (rt.world) rt.call("setWorld", rt.world);
      rt.call("setSelection", rt.selection);
      rt.call("setFreeCamera", Boolean(rt.settings?.freeCamera));
      rt.call("setInsets", rt.insets);
      if (rt.avoid) rt.call("setAvoid", rt.avoid);
      rt.log("attach");
    },
    detach() {
      if (rt.engine && rt.attached) rt.call("detach");
      rt.attached = false;
    },
    onMount() {
      debug.mounts++;
      // a pack folder may have been added since: ask again (not on the very first mount: initLook does)
      if (rt.engine && rt.packs.state !== "idle") rt.loadPacks();
      rt.mounted = true;
      rt.selection = null;
      rt.drawerOpen = false;
      rt.log("mount");
    },
    onUnmount() {
      debug.unmounts++;
      rt.mounted = false;
      rt.growthPreview = null;
      rt.detach();
      rt.selection = null;
      rt.drawerOpen = false;
      rt.log("unmount");
    },
    dispose() {
      clearTimeout(rt.planetTimer);
      rt.stopDebugLoops();
      const open = rt.chats;
      rt.chats = [];
      for (const w of open) releaseLater(w.ref);
      rt.call("dispose");
      rt.engine = null;
      rt.attached = false;
      enginePromise = null;
    },

    // ---------- world ----------
    /** ctx.locale.resolveText for displayReason; null when it cannot turn the value into text. */
    resolveText(x) {
      try {
        const s = typeof ctx.locale?.resolveText === "function" ? ctx.locale.resolveText(x) : null;
        return typeof s === "string" && s ? s : null;
      } catch { return null; }
    },
    getSlots() {
      if (!slotMemory) {
        const v = readStored(SLOT_KEY, {});
        slotMemory = v && typeof v === "object" && !Array.isArray(v) ? v : {};
      }
      return slotMemory;
    },
    saveSlots(next) {
      if (!next || JSON.stringify(next) === JSON.stringify(rt.getSlots())) return;
      slotMemory = next;
      writeStored(SLOT_KEY, next);
    },
    /** Island directions on the planet (docs/M3b-world.md §8.3), remembered so islands never move. */
    getDirs() {
      if (!dirMemory) {
        const v = readStored(DIRS_KEY, {});
        dirMemory = v && typeof v === "object" && !Array.isArray(v) ? v : {};
      }
      return dirMemory;
    },
    saveDirs(next) {
      if (!next || JSON.stringify(next) === JSON.stringify(rt.getDirs())) return;
      dirMemory = next;
      writeStored(DIRS_KEY, next);
    },
    /** Stable free-agent numbering (subagentId -> 1, 2, 3...) so 大肥鱼 numbers never shuffle on refresh. */
    getFreeAgents() {
      if (!freeAgentMemory) {
        const v = readStored(FREE_KEY, {});
        freeAgentMemory = v && typeof v === "object" && !Array.isArray(v) ? v : {};
      }
      return freeAgentMemory;
    },
    saveFreeAgents(next) {
      if (!next || JSON.stringify(next) === JSON.stringify(rt.getFreeAgents())) return;
      freeAgentMemory = next;
      writeStored(FREE_KEY, next);
    },
    /** Planet-wide settings (persisted in localStorage, triggers world rebuild on change). */
    settings: planetSettings(),
    setSettings(patch) {
      rt.settings = setPlanetSettings(patch);
      if (patch && "freeCamera" in patch) rt.call("setFreeCamera", Boolean(rt.settings.freeCamera));
      rt.log("settings", patch);
      rt.emit();
      return rt.settings;
    },
    setFreeCamera(on) {
      return rt.setSettings({ freeCamera: Boolean(on) }).freeCamera;
    },
    toggleFreeCamera() {
      return rt.setFreeCamera(!rt.settings?.freeCamera);
    },

    // ---------- island makeovers (docs/M3b-world.md §4, §8.4) ----------
    /** islandId → the player's changes (Partial<IslandStyle>); a new object whenever it changes. */
    islandStyles: (() => {
      const v = readStored(STYLE_KEY, {});
      return v && typeof v === "object" && !Array.isArray(v) ? v : {};
    })(),
    /**
     * Change an island's look. null: back to its default. { preset }: that preset as a whole (earlier
     * changes dropped). Anything else is merged into the island's changes.
     */
    setIslandStyle(islandId, partial) {
      if (!islandId) return;
      const next = { ...rt.islandStyles };
      if (!partial) delete next[islandId];
      else if (typeof partial.preset === "string" && partial.preset) next[islandId] = { preset: partial.preset, ...(Number.isInteger(partial.palette) ? { palette: partial.palette } : {}) };
      else next[islandId] = { ...(next[islandId] ?? {}), ...partial };
      rt.islandStyles = next;
      writeStored(STYLE_KEY, next);
      rt.log("island-style");
      rt.emit();
    },
    stylePresets() { return PRESETS; },

    // ---------- development (docs/M3b-world.md §13): auto from work / project size × mult, or manual ----------
    /** islandId → { mode, mult, level } as the player set it; a new object whenever it changes. */
    islandGrowth: (() => {
      const v = readStored(GROWTH_KEY, {});
      return v && typeof v === "object" && !Array.isArray(v) ? v : {};
    })(),
    /** Change how an island develops: a partial setting merged in; null: back to automatic × 1. */
    setIslandGrowth(islandId, partial) {
      if (!islandId) return;
      const next = { ...rt.islandGrowth };
      if (!partial) delete next[islandId];
      else next[islandId] = { ...(next[islandId] ?? {}), ...partial };
      rt.islandGrowth = next;
      writeStored(GROWTH_KEY, next);
      rt.log("island-growth");
      rt.emit();
    },
    /** Transient frontend-only growth level preview ({ islandId, level } | null). Never saved to blueprint or localStorage. */
    growthPreview: null,
    setGrowthPreview(islandId, level) {
      if (!islandId || level == null) {
        if (rt.growthPreview === null) return;
        rt.growthPreview = null;
        rt.log("growth-preview", { level: null });
        rt.emit();
        return;
      }
      const lv = Math.max(1, Math.min(6, Math.round(Number(level) || 1)));
      if (rt.growthPreview?.islandId === islandId && rt.growthPreview?.level === lv) return;
      rt.growthPreview = { islandId, level: lv };
      rt.log("growth-preview", { islandId, level: lv });
      rt.emit();
    },
    clearGrowthPreview() {
      rt.setGrowthPreview(null, null);
    },
    /**
     * islandId → { files, capped, source } or { error }: the size of each island's project (its island
     * size). Counts are kept between openings, so islands do not change size while they are recounted.
     */
    projectSizes: (() => {
      const v = readStored(SIZE_KEY, {});
      const out = {};
      if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (x && Number.isFinite(x.files)) out[k] = { files: x.files, capped: !!x.capped, source: x.source ?? "folder" };
      return out;
    })(),
    /**
     * sessionId → { turns, tools, files, outTokens }: growth of conversations older than the plugin,
     * folded by the host (lib/host-history.js). Kept between openings, so old islands open at their
     * level instead of rising again each time.
     */
    historyTotals: (() => {
      const v = readStored(HISTORY_KEY, {});
      const out = {};
      if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (x && Number.isFinite(x.outTokens)) out[k] = x;
      return out;
    })(),
    saveHistoryTotals(next) {
      rt.historyTotals = next;
      writeStored(HISTORY_KEY, next);
    },
    saveProjectSizes(next) {
      rt.projectSizes = next;
      const keep = {};
      for (const [k, x] of Object.entries(next)) if (Number.isFinite(x?.files)) keep[k] = { files: x.files, capped: x.capped, source: x.source };
      writeStored(SIZE_KEY, keep);
    },

    // ---------- names (docs/M3a-game.md §2): sessionId → the person's name, kept for good ----------
    /** The table buildWorld starts from (a new object whenever it changes, so the world rebuilds). */
    names: (() => {
      const v = readStored(NAMES_KEY, {});
      return v && typeof v === "object" && !Array.isArray(v) ? v : {};
    })(),
    /** Player-uploaded custom name list ({ label, names: string[] }) or null for built-in default names. */
    customNamePool: (() => {
      const v = readStored(NAME_POOL_KEY, null);
      const list = normalizeNamePool(Array.isArray(v) ? v : v?.names);
      if (!list.length) return null;
      const label = typeof v?.label === "string" && v.label.trim() ? v.label.trim().slice(0, 60) : "自定义名单";
      return { label, names: list };
    })(),
    /** buildWorld handed out names to newcomers: remember them (same table otherwise, no rebuild). */
    saveNames(next) {
      if (!next || next === rt.names) return;
      const a = Object.keys(next), b = rt.names;
      if (a.length === Object.keys(b).length && a.every((k) => b[k] === next[k])) return;
      rt.names = next;
      writeStored(NAMES_KEY, next);
    },
    /** Upload and activate a custom name pool; optionally reassign all existing people right away. */
    setCustomNamePool(list, { label = "自定义名单", reassign = true } = {}) {
      const names = normalizeNamePool(list);
      if (!names.length) return { ok: false, error: "名单里没有可用名字（每个 1–12 个字）" };
      const cleanLabel = typeof label === "string" && label.trim() ? label.trim().slice(0, 60) : "自定义名单";
      rt.customNamePool = { label: cleanLabel, names };
      writeStored(NAME_POOL_KEY, rt.customNamePool);
      if (reassign) {
        rt.names = {};
        writeStored(NAMES_KEY, rt.names);
      }
      rt.log("name-pool", { count: names.length, reassign: Boolean(reassign) });
      rt.emit();
      return { ok: true, count: names.length };
    },
    /** Drop the custom name pool and go back to built-in Eastern/Western names. */
    clearCustomNamePool({ reassign = true } = {}) {
      rt.customNamePool = null;
      writeStored(NAME_POOL_KEY, null);
      if (reassign) {
        rt.names = {};
        writeStored(NAMES_KEY, rt.names);
      }
      rt.log("name-pool-reset", { reassign: Boolean(reassign) });
      rt.emit();
      return { ok: true };
    },
    /** Clear remembered assignments so everyone gets a fresh name from the active pool. */
    reassignAllNames() {
      rt.names = {};
      writeStored(NAMES_KEY, rt.names);
      rt.log("names-reassign");
      rt.emit();
      return { ok: true };
    },
    /** 改名: 1–12 characters, nobody else may have it. */
    renamePerson(id, raw) {
      const c = checkName(raw);
      if (!c.ok) return c;
      if (!id) return { ok: false, error: "找不到这个人" };
      if (rt.names[id] === c.name) return { ok: true };
      for (const [other, n] of Object.entries(rt.names)) if (other !== id && n === c.name) return { ok: false, error: `已经有人叫 ${c.name} 了` };
      rt.names = { ...rt.names, [id]: c.name };
      writeStored(NAMES_KEY, rt.names);
      rt.log("rename");
      rt.emit();
      return { ok: true };
    },
    /** Where a name came from (custom list or built-in Eastern/Western pool), or null if manually renamed. */
    nameInfo(name) { return nameInfo(name, rt.customNamePool?.names ?? null); },

    pushWorld(world) {
      rt.world = world;
      rt.call("setWorld", world);
      rt.saveSlots(world.slotMemory);
      rt.saveDirs(world.dirMemory);
      rt.saveNames(world.names);
      if (world.freeAgentMemory) rt.saveFreeAgents(world.freeAgentMemory);
      // Answer states for interactions that are gone (and settled) are no longer needed.
      const live = new Set(world.inbox.map(answerKey));
      for (const [k, v] of rt.answers) if (!live.has(k) && v.state !== "pending") rt.answers.delete(k);
      if (rt.selection && !resolveSelection(world, rt.selection)) rt.select(null);
      rt.tryReveal();
      if (rt.drawerOpen && world.inbox.length === 0) { rt.drawerOpen = false; rt.emit(); }
      // (panels that show the world as it is now, e.g. 改造's level line, re-render with it)
      else if (rt.worldWatchers > 0) rt.emit();
    },

    // ---------- selection & camera ----------
    select(sel) {
      const next = sel ?? null;
      if (sameSelection(next, rt.selection)) return;
      rt.selection = next;
      rt.call("setSelection", next);
      rt.emit();
    },
    /** Fly to a session: its person if outside, else its island. */
    focusPerson(id) {
      const w = rt.world;
      if (!w) return;
      const ix = indexOf(w);
      if (ix.personById.has(id)) rt.call("focusPerson", id);
      else if (ix.residentById.has(id)) rt.call("focusIsland", ix.residentById.get(id).islandId);
    },
    /** Select and fly to a session (status chips, inbox titles, busy list). */
    flyTo(id) {
      const w = rt.world;
      if (!w) return;
      const ix = indexOf(w);
      if (ix.personById.has(id) || ix.residentById.has(id)) {
        rt.select({ kind: "person", id });
        rt.focusPerson(id);
      } else {
        const it = ix.inboxBySession.get(id);
        if (it?.islandId) { rt.select({ kind: "island", islandId: it.islandId }); rt.call("focusIsland", it.islandId); }
      }
    },
    /**
     * The top bar's counters: fly to the next person in that state (most recent first, round and
     * round) and select them; 干活 also opens their conversation window (or brings it to the front).
     */
    cycleState(state) {
      const next = rt.peekCycle(state);
      if (!next) return null;
      rt.chipCursor[state] = next.id;
      rt.flyTo(next.id); // (only there: talking is its own button — decision 76)
      rt.log("jump", { state, index: next.index, total: next.total });
      rt.emit(); // (the counters' tooltips say who is next)
      return next;
    },
    /** Who that counter goes to next: { id, index, total } or null. */
    peekCycle(state) {
      return nextInCycle(rt.world?.byState?.[state] ?? [], rt.chipCursor[state] ?? null);
    },
    focus(id) {
      const w = rt.world;
      if (w && indexOf(w).islandById.has(id)) return rt.call("focusIsland", id);
      return rt.focusPerson(id);
    },
    turnTo(islandId, opts) {
      debug.turned = { islandId, at: Date.now() };
      return rt.call("turnTo", islandId, opts ?? { ms: 800 });
    },
    overview() { return rt.call("overview"); },
    setDayMode(mode) {
      const m = DAY_MODES.includes(mode) ? mode : "auto";
      rt.dayMode = m;
      writeStored(DAY_KEY, m);
      rt.call("setDayMode", m);
      rt.emit();
    },
    /**
     * Pixels of the panel covered by cards (not part of contract §3 yet): an engine that has
     * setInsets can centre focused islands / people in the uncovered rect. No-op otherwise.
     */
    setInsets(ins) {
      const a = rt.insets;
      if (a.top === ins.top && a.right === ins.right && a.bottom === ins.bottom && a.left === ins.left) return;
      rt.insets = ins;
      rt.call("setInsets", ins);
    },
    /** Overlay rects (panel px): the engine keeps its labels and rim markers out of them. */
    setAvoid(rects) {
      const key = JSON.stringify(rects);
      if (key === rt.avoidKey) return;
      rt.avoidKey = key;
      rt.avoid = rects;
      rt.call("setAvoid", rects);
    },
    // ---------- character packs (模型) and animation sets (动作) ----------
    /** Ask the host what packs there are. The built-in ones are always offered, even if this fails. */
    loadPacks() {
      if (packsPromise) return packsPromise;
      const prev = rt.packs;
      rt.packs = { ...prev, state: "loading" };
      rt.emit();
      packsPromise = (async () => {
        try {
          const res = await fetch(PACKS_URL, { credentials: "same-origin", cache: "no-store" });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const body = await res.json();
          const okId = (x) => x && typeof x.id === "string" && x.id && x.id !== "chibi" && x.id !== "default" && typeof x.base === "string";
          const models = (Array.isArray(body?.packs) ? body.packs : []).filter((x) => okId(x) && x.pack && typeof x.pack === "object");
          const anims = (Array.isArray(body?.anims) ? body.anims : []).filter((x) => okId(x) && typeof x.url === "string");
          rt.packs = { state: "ready", models: [BUILTIN_PACK, ...models], anims: [BUILTIN_ANIMS, ...anims], errors: Array.isArray(body?.errors) ? body.errors : [] };
        } catch (err) {
          // keep what an earlier answer offered (the current pack stays selectable)
          rt.packs = { ...prev, state: "error", error: msg(err) };
          rt.fail("packs", err);
        }
        animsCache.clear();
        packsPromise = null;
        rt.emit();
        return rt.packs;
      })();
      return packsPromise;
    },
    /** Once the engine exists: list the packs, then put the remembered model and moves on screen. */
    async initLook() {
      await rt.loadPacks();
      const L = rt.look;
      if (L.pack !== L.shownPack) rt.applyPack(L.pack);
      if (L.anims !== L.shownAnims) rt.applyAnims(L.anims);
    },
    /** The user picked a model: remember it and switch (stays on the old one if it cannot load). */
    choosePack(id) { writeStored(PACK_KEY, id); return rt.applyPack(id); },
    chooseAnims(id) { writeStored(ANIMS_KEY, id); return rt.applyAnims(id); },
    applyPack(id) {
      const L = rt.look;
      const entry = rt.packs.models.find((m) => m.id === id);
      if (!entry) { // not offered (any more): show what is on screen; the remembered choice stays
        if (rt.packs.state !== "loading") L.pack = L.shownPack;
        rt.emit();
        return Promise.resolve(null);
      }
      L.pack = id;
      const e = rt.engine;
      if (!e || typeof e.setCharacterPack !== "function") { rt.emit(); return Promise.resolve(null); }
      const token = ++packToken;
      L.packState = "loading";
      L.error = null;
      rt.emit();
      const desc = entry.kind === "builtin" ? { id: "chibi", kind: "builtin" } : { ...entry.pack, id: entry.id, base: entry.base };
      const t0 = performance.now();
      return Promise.resolve().then(() => e.setCharacterPack(desc)).then((info) => {
        if (token !== packToken || info?.superseded) return info ?? null;
        L.shownPack = id;
        L.packState = "idle";
        rt.log("pack", { id, ms: Math.round(performance.now() - t0) });
        rt.emit();
        return info;
      }, (err) => {
        if (token !== packToken) return null;
        L.packState = "error";
        L.pack = L.shownPack;
        L.error = `模型「${entry.name}」没加载出来：${msg(err)}`;
        L.errorAt = Date.now();
        rt.fail("pack", err);
        rt.emit();
        return null;
      });
    },
    applyAnims(id) {
      const L = rt.look;
      const entry = rt.packs.anims.find((a) => a.id === id);
      if (!entry) {
        if (rt.packs.state !== "loading") L.anims = L.shownAnims;
        rt.emit();
        return Promise.resolve(null);
      }
      L.anims = id;
      const e = rt.engine;
      if (!e || typeof e.setAnimationSet !== "function") { rt.emit(); return Promise.resolve(null); }
      const token = ++animsToken;
      L.animsState = "loading";
      L.error = null;
      rt.emit();
      const load = entry.kind === "builtin" ? Promise.resolve(null)
        : animsCache.has(id) ? Promise.resolve(animsCache.get(id))
          : fetch(entry.url, { credentials: "same-origin", cache: "no-cache" }).then((res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
          }).then((json) => { animsCache.set(id, json); return json; });
      return load.then((json) => {
        if (token !== animsToken) return null;
        const info = e.setAnimationSet(json);
        L.shownAnims = id;
        L.animsState = "idle";
        rt.log("anims", { id });
        rt.emit();
        return info;
      }).catch((err) => {
        if (token !== animsToken) return null;
        L.animsState = "error";
        L.anims = L.shownAnims;
        L.error = `动作「${entry.name}」没加载出来：${msg(err)}`;
        L.errorAt = Date.now();
        rt.fail("anims", err);
        rt.emit();
        return null;
      });
    },
    clearLookError() { if (rt.look.error) { rt.look.error = null; rt.emit(); } },

    setDrawer(open) { if (rt.drawerOpen !== open) { rt.drawerOpen = open; rt.emit(); } },
    setInboxCollapsed(c) { if (rt.inboxCollapsed !== c) { rt.inboxCollapsed = c; rt.emit(); } },

    // ---------- actions ----------
    /** 打开对话: in a conversation window on the planet page when this DSH can embed one, else DSH's own page. */
    openSession(id) {
      if (rt.canEmbed()) rt.openChat(id);
      else rt.openInDsh(id);
    },
    /** DSH's conversation page (leaves the planet). */
    openInDsh(id) {
      rt.stayUntil = 0; // (asked for: leaving the planet is the point)
      rt.log("open-session");
      try { ctx.uiWorkspace?.openSession(id); } catch (err) { rt.fail("openSession", err); rt.emit(); }
    },
    /**
     * DSH's right-hand panels (files, terminal, …: ctx.get("sidebarRight")). They only exist beside
     * DSH's own conversation page, never next to the planet. null: this DSH has none.
     */
    dshSidebar() {
      try {
        const s = typeof ctx.get === "function" ? ctx.get("sidebarRight") : null;
        return typeof s?.openTab === "function" ? s : null;
      } catch { return null; }
    },
    /** Whether 在 DSH 里看文件 / 开终端 can be offered: the panel service, and that kind of tab registered (when DSH says). */
    canOpenDshTab(kind) {
      if (!rt.dshSidebar()) return false;
      try {
        const tabs = ctx.get("sidebarRightTabs");
        return typeof tabs?.get !== "function" || tabs.get(kind) !== undefined;
      } catch { return true; }
    },
    /**
     * 在 DSH 里看文件 / 开终端: DSH's conversation page for the session (leaves the planet), then, once
     * that page has mounted its panels, open the tab there ("files" | "terminal"). Until then
     * sidebarRight throws "no session surface is mounted": tried again every `every` ms, `tries`
     * times (~2 s). → { ok: true, tries } · { ok: false, error } (logged for the debug panel).
     */
    openInDshTab(id, kind, { tries = 20, every = 100 } = {}) {
      if (!id || !rt.canOpenDshTab(kind)) return Promise.resolve({ ok: false, error: "这个 DSH 没有右侧栏" });
      rt.log("open-dsh-tab", { kind });
      rt.openInDsh(id);
      return new Promise((resolve) => {
        let n = 0;
        const tick = () => {
          n++;
          try {
            const s = rt.dshSidebar();
            if (!s) throw new Error("sidebarRight: gone");
            // (another conversation's page may still be on screen for a moment: wait for this one's)
            const on = typeof s.mounted?.getSnapshot === "function" ? s.mounted.getSnapshot() : id;
            if (on !== id) throw new Error(`sidebarRight: no session surface is mounted for ${id}`);
            s.openTab(kind, { revealIfOpened: true });
            rt.log("dsh-tab", { kind, tries: n });
            resolve({ ok: true, tries: n });
          } catch (err) {
            if (n < tries) { setTimeout(tick, every); return; }
            rt.fail(`openTab.${kind}`, err);
            rt.emit();
            resolve({ ok: false, error: msg(err) });
          }
        };
        setTimeout(tick, 0);
      });
    },

    // ---------- 找人: what was said in conversations (DSH's session search; off in a stock DSH) ----------
    /** Whether this DSH has session search at all (an older one has no sessions.search: no section). */
    canSearch() { return typeof ctx.sessions?.search === "function"; },
    /** The last search found search switched off in this DSH: 找人 shows its line at once next time. */
    searchOff: false,
    /**
     * Search conversation contents (contentSearch.js searchOutcome): { kind: "hits", items, hasMore }
     * · { kind: "off" } · { kind: "error", message } · { kind: "aborted" } (signal fired: ignore it).
     */
    async searchContent(raw, signal) {
      const query = searchQuery(raw);
      if (!query) return { kind: "hits", items: [], hasMore: false };
      if (!rt.canSearch()) return { kind: "error", message: "这个 DSH 不能搜对话内容" };
      let result = null, thrown = null;
      try { result = await ctx.sessions.search(query, signal); } catch (err) { thrown = err ?? new Error("search failed"); }
      const out = searchOutcome(result, { aborted: Boolean(signal?.aborted), thrown });
      if (out.kind === "aborted") return out;
      rt.searchOff = out.kind === "off";
      if (out.kind === "error") rt.fail("search", out.message);
      rt.log("search", { kind: out.kind, hits: out.items?.length ?? 0 });
      return out;
    },
    /** Whether this DSH exposes conversation.input.requestDraftInitialization to pre-fill an embedded chat window. */
    canInitDraft() {
      try {
        const conv = typeof ctx.get === "function" ? ctx.get("conversation") : ctx.conversation;
        return typeof conv?.input?.requestDraftInitialization === "function";
      } catch { return false; }
    },
    /** Pre-fill the composer draft of a retained embedded conversation without leaving the planet. */
    initChatDraft(id, ref, prompt) {
      if (typeof prompt !== "string" || !prompt) return false;
      try {
        const conv = typeof ctx.get === "function" ? ctx.get("conversation") : ctx.conversation;
        const binding = (typeof ctx.sessions?.binding === "function" ? ctx.sessions.binding(id) : null) ?? ref?.binding;
        if (!binding || typeof conv?.input?.requestDraftInitialization !== "function") return false;
        const res = conv.input.requestDraftInitialization(binding, { prompt });
        return res === "applied" || res === "preserved";
      } catch (err) {
        rt.fail("chat-draft", err);
        return false;
      }
    },
    /** Pick a workspace for a new session when the caller did not specify one (most recently updated first). */
    defaultWorkspaceId() {
      const items = Array.isArray(rt.wsSnapshot?.items) ? rt.wsSnapshot.items.filter((w) => w && w.workspaceId) : [];
      if (items.length) {
        const sorted = [...items].sort((a, b) => (b.updatedAt ?? b.createdAt ?? 0) - (a.updatedAt ?? a.createdAt ?? 0));
        return sorted[0].workspaceId;
      }
      return projectIslands(rt.world)[0]?.workspaceId ?? null;
    },
    /**
     * 新对话: in a workspace, created without leaving the planet and opened in a window (with an
     * optional pre-filled composer draft via conversation.input.requestDraftInitialization). A fresh
     * session (sessions.create), not connectWorkspace's reuse of a blank one: DSH 0.2.2 fails the
     * first turn in a reused blank (left over from 0.2.1: session/end-seed and a model selection
     * appended on reuse) with "Cannot read properties of undefined (reading 'length')" — seen with
     * Claude. connectWorkspace stays the fallback.
     */
    async startSession(workspaceId, options = {}) {
      const prompt = typeof options?.prompt === "string" && options.prompt ? options.prompt : undefined;
      const targetWs = workspaceId || (prompt ? rt.defaultWorkspaceId() : null);
      rt.log("start-session", { workspace: Boolean(targetWs), prompt: Boolean(prompt) });
      try {
        if (targetWs && rt.canEmbed() && (!prompt || rt.canInitDraft())) {
          let id = null;
          if (typeof ctx.sessions?.create === "function") {
            try {
              const r = await ctx.sessions.create({ workspaceId: targetWs });
              id = typeof r === "string" ? r : r?.ok ? r.value?.sessionId ?? null : null;
              if (!id) rt.fail("sessions.create", r?.error?.message ?? "no session id");
            } catch (err) { rt.fail("sessions.create", err); }
          }
          if (!id && typeof ctx.uiWorkspace?.connectWorkspace === "function") id = await ctx.uiWorkspace.connectWorkspace(targetWs);
          if (typeof id === "string" && id) {
            rt.openChat(id, prompt ? { prompt } : undefined);
            return { ok: true, id, embedded: true };
          }
        }
        if (typeof ctx.uiWorkspace?.startSession !== "function") return { ok: false, error: "这里开不了新对话" };
        if (workspaceId || prompt) ctx.uiWorkspace.startSession(workspaceId ?? undefined, prompt ? { prompt } : undefined);
        else ctx.uiWorkspace.startSession();
        return { ok: true, embedded: false };
      } catch (err) {
        rt.fail("startSession", err);
        rt.emit();
        return { ok: false, error: msg(err) };
      }
    },

    // ---------- DSH's own actions: projects (workspaces) and conversations (sessions) ----------
    // Each returns { ok: true, … } or { ok: false, error } (the card shows the error; rt.fail logs it
    // for the debug panel). Input that DSH would refuse is caught first (dshActions.js).
    /**
     * DSH's workspaces service (create / rename / delete / pin / archive), looked up when needed: it is
     * not in index.jsx's inject list, so a DSH without it still loads the planet. null: none.
     */
    workspaces() {
      try {
        const s = typeof ctx.get === "function" ? ctx.get("workspaces") : null;
        if (s) return s;
      } catch { /* not provided */ }
      return ctx.uiWorkspace?.workspaces ?? null;
    },
    /** The workspaces snapshot the page last read (useWorld.js): pinned and archived session ids. */
    wsSnapshot: null,
    isPinned(id) {
      const p = rt.wsSnapshot?.pinnedSessionIds;
      return Array.isArray(p) && p.includes(id);
    },
    /** What this DSH lets the planet do: buttons for anything else are not shown. */
    can() {
      const w = rt.workspaces();
      const ui = ctx.uiWorkspace;
      const has = (name) => typeof ui?.[name] === "function" || typeof w?.[name] === "function";
      return {
        newProject: typeof w?.create === "function",
        renameProject: typeof w?.rename === "function",
        removeProject: typeof w?.delete === "function",
        renameSession: typeof ctx.sessions?.using === "function",
        pin: has("pinSession") && has("unpinSession"),
        archive: has("archiveSession"),
      };
    },
    /** Run one DSH call: { ok: true, value } or { ok: false, error } (logged for the debug panel). */
    async dsh(name, fn) {
      rt.log(name);
      try {
        const value = await fn();
        rt.emit();
        return { ok: true, value };
      } catch (err) {
        rt.fail(name, err);
        rt.emit();
        return { ok: false, error: errorText(err) };
      }
    },
    /**
     * 新项目, step 1: DSH's folder picker (the desktop shell's own when there is one, as DSH's
     * directory flow does). { ok, path } · { ok: false, cancelled } · { ok: false, unavailable, error }.
     */
    async pickFolder() {
      const desktop = globalThis.__DSH_DIRECTORY_PICKER__;
      const pick = typeof desktop?.pick === "function" ? () => desktop.pick()
        : typeof ctx.uiWorkspace?.pickDirectory === "function" ? () => ctx.uiWorkspace.pickDirectory() : null;
      if (!pick) return { ok: false, unavailable: true, error: "这里打不开选文件夹的窗口" };
      rt.log("pick-folder");
      // (DSH must not take us to its conversation page while the picker is open: stay.js)
      rt.stayUntil = Date.now() + 10 * 60 * 1000;
      try {
        let path = await pick();
        rt.stayUntil = Date.now() + 3000;
        if (path && typeof path === "object" && typeof path.path === "string") path = path.path;
        if (path == null || path === "") return { ok: false, cancelled: true };
        if (typeof path !== "string") throw new Error(`选到的不是路径（${typeof path}）`);
        return { ok: true, path };
      } catch (err) {
        rt.stayUntil = Date.now() + 3000;
        rt.fail("pickFolder", err);
        rt.emit();
        const m = errorText(err);
        return { ok: false, unavailable: /unavailable/.test(m), error: m };
      }
    },
    /** 新项目, step 2: the folder becomes a DSH workspace; its island is selected and flown to once it is on the planet. */
    async newProject(path) {
      const p = String(path ?? "").trim();
      if (!p) return { ok: false, error: "先选一个文件夹" };
      const svc = rt.workspaces();
      if (typeof svc?.create !== "function") return { ok: false, error: "这个 DSH 不能在这里新建项目" };
      rt.stayUntil = Date.now() + 5000;
      const r = await rt.dsh("newProject", () => svc.create({ path: p }));
      if (!r.ok) return r;
      const workspaceId = r.value?.workspaceId;
      if (!workspaceId) { rt.fail("newProject", "DSH 没有回新项目的 id"); return { ok: false, error: "DSH 没有回新项目的 id" }; }
      const islandId = islandIdOf(workspaceId);
      rt.revealIsland(islandId);
      return { ok: true, workspaceId, islandId, title: r.value.title || folderName(r.value.path ?? p) };
    },
    /** Select and fly to an island as soon as it is on the planet (a new project arrives with the next world). */
    pendingReveal: null,
    revealIsland(islandId) {
      rt.pendingReveal = { islandId, at: Date.now() };
      rt.tryReveal();
    },
    tryReveal() {
      const p = rt.pendingReveal;
      if (!p) return;
      if (Date.now() - p.at > 30000) { rt.pendingReveal = null; return; }
      if (!rt.world || !indexOf(rt.world).islandById.has(p.islandId)) return;
      rt.pendingReveal = null;
      rt.select({ kind: "island", islandId: p.islandId });
      rt.call("focusIsland", p.islandId);
    },
    /** 改项目名 (DSH's workspace title; the folder keeps its name). */
    async renameProject(workspaceId, raw) {
      const projects = projectIslands(rt.world);
      const c = checkProjectName(raw, projects, workspaceId);
      if (!c.ok) return c;
      if (projects.find((i) => i.workspaceId === workspaceId)?.title === c.title) return { ok: true };
      const svc = rt.workspaces();
      if (typeof svc?.rename !== "function") return { ok: false, error: "这个 DSH 不能在这里改项目名" };
      return rt.dsh("renameProject", () => svc.rename(workspaceId, c.title));
    },
    /** 移除项目: out of DSH's list only (DSH keeps the folder and the conversations; they go to 未分组). */
    async removeProject(workspaceId) {
      const svc = rt.workspaces();
      if (typeof svc?.delete !== "function") return { ok: false, error: "这个 DSH 不能在这里移除项目" };
      return rt.dsh("removeProject", () => svc.delete(workspaceId));
    },
    /** 改对话标题: the DSH conversation's title (the person's game name is rt.renamePerson). */
    async renameSession(id, raw) {
      const c = checkSessionTitle(raw);
      if (!c.ok) return c;
      if (typeof ctx.sessions?.using !== "function") return { ok: false, error: "这个 DSH 不能在这里改标题" };
      // as DSH's sidebar renames (dsh-client-ui-workspace renameSession)
      return rt.dsh("renameSession", async () => {
        const result = await ctx.sessions.using(id, { source: "workspaceOperation" }, (ref) => ref.binding.session.rename(c.title));
        if (result && result.ok === false) throw new Error(result.error?.message ?? "没改成");
        return result?.value ?? null;
      });
    },
    /** 置顶 / 取消置顶 (uiWorkspace's also keeps DSH's sidebar order; the bare service otherwise). */
    pinSession(id) { return rt.sessionCall("pinSession", id); },
    unpinSession(id) { return rt.sessionCall("unpinSession", id); },
    sessionCall(name, id, ...args) {
      const ui = ctx.uiWorkspace;
      const svc = rt.workspaces();
      const fn = typeof ui?.[name] === "function" ? () => ui[name](id, ...args)
        : typeof svc?.[name] === "function" ? () => svc[name](id, ...args) : null;
      if (!fn) return Promise.resolve({ ok: false, error: "这个 DSH 不能在这里这样做" });
      return rt.dsh(name, fn);
    },
    /**
     * 归档: the person leaves the planet (archived sessions are not shown). DSH refuses while work is
     * running: { ok: false, busy: true, activity } — then { stop: true } stops it and archives.
     */
    async archiveSession(id, { stop = false } = {}) {
      const ui = ctx.uiWorkspace;
      const svc = rt.workspaces();
      const fn = typeof ui?.archiveSession === "function" ? (o) => ui.archiveSession(id, o)
        : typeof svc?.archiveSession === "function" ? (o) => svc.archiveSession(id, o) : null;
      if (!fn) return { ok: false, error: "这个 DSH 不能在这里归档" };
      rt.log("archiveSession", { stop });
      // archiving the conversation DSH's own page shows makes DSH switch to that page (clearMain): stay
      rt.stayUntil = Date.now() + 5000;
      try {
        await fn(stop ? { stopActivity: true } : {});
      } catch (err) {
        const activity = archiveRefusal(err);
        if (activity && !stop) return { ok: false, busy: true, activity };
        rt.fail("archiveSession", err);
        rt.emit();
        return { ok: false, error: errorText(err) };
      }
      if (rt.chats.some((w) => w.id === id)) rt.closeChat(id);
      if (rt.selection?.kind === "person" && rt.selection.id === id) rt.select(null);
      rt.emit();
      return { ok: true };
    },

    // ---------- conversation windows (the M3a dock, now floating windows: ChatWindows.jsx, chatWindows.js) ----------
    /**
     * The open conversations: [{ id, ref, at, openedAt, min, max, rect }] (chatWindows.js), at most
     * MAX_OPEN. The session references live here, not in a component, because DSH unmounts the panel
     * on every switch: coming back shows the same windows. Not kept across a reload.
     */
    chats: [],
    /** The front window (most recently focused, not minimized), or null. */
    get chat() { return topWin(rt.chats); },
    /** "float" (windows over the planet) or "dock" (a narrow panel: one docked window), set by index.jsx. */
    chatMode: "float",
    /** Where windows may go right now ({ x, y, w, h }, planet-area px; ChatWindows.jsx), for placing new ones. */
    chatBounds: null,
    /** sessionId → { x, y, w, h }: each conversation's window as the user last left it (sizes and places only). */
    chatGeometry: readGeometry(readStored(WINDOWS_KEY, {})),
    /**
     * How many windows may be open at once: MAX_OPEN unless lowered from the console (several
     * embedded conversations at once is new to DSH: 1 is the old dock's behaviour, as a way back).
     */
    chatLimit: (() => {
      const n = readStored(CHAT_LIMIT_KEY, MAX_OPEN);
      return Number.isInteger(n) && n >= 1 && n <= MAX_OPEN ? n : MAX_OPEN;
    })(),
    setChatLimit(n) {
      const k = Number.isInteger(n) ? Math.min(MAX_OPEN, Math.max(1, n)) : MAX_OPEN;
      rt.chatLimit = k;
      writeStored(CHAT_LIMIT_KEY, k);
      // close the least recently used ones past the new limit
      while (rt.chats.length > k) {
        const old = [...rt.chats].sort((a, b) => a.at - b.at)[0];
        rt.closeChat(old.id);
      }
      return k;
    },
    /** { SessionProvider, renderSlot } from the panel's props (index.jsx), or null: no embedding. */
    embedKit: null,
    canEmbed() { return rt.embedKit !== null && typeof ctx.sessions?.retain === "function"; },
    /** An apprentice (a sub-agent's session, active or free agent) on the planet now. */
    isApprentice(id) {
      const w = rt.world;
      const p = w ? indexOf(w).personById.get(id) : null;
      return Boolean(p && (p.sub === true || p.free === true));
    },
    /**
     * Open a conversation's window, or bring it to the front (restored) when it is open already.
     * When DSH will not retain the session (sessions.retain throws): DSH's own page; for an apprentice
     * (DSH may not know a sub-agent yet: "unknown session") the window opens with its error note
     * instead, with 再试一次 (retryChat).
     */
    openChat(id, { prompt } = {}) {
      if (!id) return;
      const existing = rt.chats.find((w) => w.id === id);
      if (existing) {
        if (prompt && existing.ref) rt.initChatDraft(id, existing.ref, prompt);
        rt.focusChat(id);
        return;
      }
      rt.markRead(id);
      let ref = null, error = null;
      try {
        // never "mainView": that source decides which session DSH's own conversation page shows
        ref = ctx.sessions.retain(id, { source: "dshPlanet" });
      } catch (err) {
        rt.fail("chat", err);
        if (!rt.isApprentice(id)) { rt.openInDsh(id); return; }
        error = msg(err) || "打不开";
      }
      if (ref && prompt) rt.initChatDraft(id, ref, prompt);
      const { list, evicted } = openWin(rt.chats, { id, ref, error }, stamp(), rt.chatLimit);
      // where it goes: where the user last left it, else the next free step of the cascade (among
      // the windows that stay; until the panel has been measured ChatWindows.jsx cascades it)
      const b = rt.chatBounds;
      const taken = list.filter((w) => w.id !== id && !w.min && !w.max && w.rect).map((w) => (b ? clampRect(w.rect, b) : w.rect));
      const rect = rt.chatGeometry[id] ?? (b && b.w > 0 ? cascadeRect(b, taken) : null);
      rt.chats = list.map((w) => (w.id === id ? { ...w, rect } : w));
      rt.log("chat-open", { open: list.length, evicted: evicted.length });
      rt.emit();
      for (const w of evicted) releaseLater(w.ref);
    },
    /** 再试一次 in a window whose session DSH would not retain: retain again (the note stays if it fails again). */
    retryChat(id) {
      const w = rt.chats.find((x) => x.id === id);
      if (!w || w.ref) return;
      let ref = null, error = null;
      try { ref = ctx.sessions.retain(id, { source: "dshPlanet" }); } catch (err) { rt.fail("chat", err); error = msg(err) || "打不开"; }
      rt.log("chat-retry", { ok: Boolean(ref) });
      rt.chats = rt.chats.map((x) => (x.id === id ? { ...x, ref, error, tries: (x.tries ?? 0) + 1 } : x));
      rt.emit();
    },
    /** The M key: minimize every window, or bring them all back when all are minimized. → "min" | "restored" | null */
    toggleAllChats() {
      const next = toggleAllMin(rt.chats);
      if (next === rt.chats) return null;
      rt.chats = next;
      const min = next.every((w) => w.min);
      rt.log("chat-all", { min });
      rt.emit();
      return min ? "min" : "restored";
    },
    /** To the front (and back from minimized). */
    /**
     * 交差 seen: DSH clears a finished conversation's completionUnread only while its own conversation
     * page holds it (retainedBy.mainView: dsh-client-ui-session reconcileStatus). Opening it here does
     * not, so hold it that way for a moment. (The page keeps showing what it showed: it only follows
     * its own current reference.)
     */
    markRead(id) {
      const w = rt.world;
      if (!w || typeof ctx.sessions?.retain !== "function") return;
      const ix = indexOf(w);
      const state = ix.personById.get(id)?.state ?? ix.residentById.get(id)?.state;
      if (state !== "done") return;
      let ref = null;
      try { ref = ctx.sessions.retain(id, { source: "mainView" }); } catch (err) { rt.fail("mark-read", err); return; }
      rt.log("mark-read");
      setTimeout(() => { try { ref?.release?.(); } catch { /* already gone */ } }, 400);
    },
    focusChat(id) {
      rt.markRead(id);
      const next = focusWin(rt.chats, id, stamp());
      if (next === rt.chats) return;
      rt.chats = next;
      rt.emit();
    },
    minimizeChat(id) {
      const next = minimizeWin(rt.chats, id);
      if (next === rt.chats) return;
      rt.chats = next;
      rt.log("chat-min");
      rt.emit();
    },
    toggleMaxChat(id) {
      const next = toggleMaxWin(rt.chats, id, stamp());
      if (next === rt.chats) return;
      rt.chats = next;
      rt.emit();
    },
    /** The user moved or resized a window: there it stays, also the next time this conversation opens. */
    setChatRect(id, rect) {
      const next = placeWin(rt.chats, id, rect);
      if (next === rt.chats) return;
      rt.chats = next;
      rt.chatGeometry = rememberGeometry(rt.chatGeometry, id, rect);
      writeStored(WINDOWS_KEY, rt.chatGeometry);
      rt.emit();
    },
    /** Close a window (no id: the front one); its session reference is released once React let go of it. */
    closeChat(id) {
      const target = id ?? rt.chat?.id;
      if (!target) return;
      const { list, closed } = closeWin(rt.chats, target);
      if (!closed) return;
      rt.chats = list;
      rt.log("chat-close", { open: list.length });
      rt.emit();
      releaseLater(closed.ref);
    },
    /** 游戏模式: DSH's left sidebar in or out (toggle only: DSH has no getter). */
    toggleSidebar() {
      try { ctx.layout?.toggleSidebar(); rt.log("sidebar"); } catch (err) { rt.fail("sidebar", err); rt.emit(); }
    },
    /** The whole window full screen (system), or back. */
    toggleFullscreen() {
      try {
        if (document.fullscreenElement) document.exitFullscreen?.();
        else document.documentElement.requestFullscreen?.()?.catch?.((err) => { rt.fail("fullscreen", err); rt.emit(); });
        rt.log("fullscreen");
      } catch (err) { rt.fail("fullscreen", err); rt.emit(); }
    },
    answerState(item) { return rt.answers.get(answerKey(item)) ?? null; },
    async answer(item, decision) {
      const key = answerKey(item);
      if (rt.answers.get(key)?.state === "pending") return;
      const at = Date.now();
      rt.answers.set(key, { decision, state: "pending", at });
      const rec = { sessionId: item.sessionId, kind: item.kind, decision, at, result: "pending", ms: null };
      debug.answers.push(rec);
      if (debug.answers.length > 10) debug.answers.shift();
      rt.emit();
      try {
        if (typeof item.interaction?.answer !== "function") throw new Error("这条不能在这里回答");
        await item.interaction.answer(decision);
        rt.answers.set(key, { decision, state: "done", at });
        rec.result = "ok";
      } catch (err) {
        rt.answers.set(key, { decision, state: "error", at, error: msg(err) || "未知错误" });
        rec.result = `error: ${msg(err)}`;
        rt.fail("answer", err);
      }
      rec.ms = Date.now() - at;
      if (rt.world && !rt.world.inbox.some((it) => answerKey(it) === key) && rt.answers.get(key)?.state === "done") rt.answers.delete(key);
      rt.emit();
      if (rt.debugOpen) rt.report(true);
    },
    async refreshCold(ids) {
      const fn = ctx.sessions?.refreshProjections;
      if (typeof fn !== "function") { debug.refresh = { error: "没有 sessions.refreshProjections", at: Date.now() }; return; }
      if (!ids.length) { debug.refresh = { requested: 0, at: Date.now() }; return; }
      const t0 = performance.now();
      debug.refresh = { running: true, requested: ids.length, at: Date.now() };
      const results = await Promise.allSettled(ids.map((id) => {
        try { return Promise.resolve(ctx.sessions.refreshProjections(id)); } catch (err) { return Promise.reject(err); }
      }));
      debug.refresh = {
        running: false, requested: ids.length, at: debug.refresh.at, ms: Math.round(performance.now() - t0),
        ok: results.filter((r) => r.status === "fulfilled").length,
        failed: results.filter((r) => r.status === "rejected").length,
        firstError: results.find((r) => r.status === "rejected")?.reason?.message ?? null,
      };
      rt.log("refresh-cold", { requested: ids.length, ms: debug.refresh.ms });
    },
    setPulse(state) { rt.pulse = state; },
    /** Where bubble summaries come from: "own" (this plugin), "agent-pulse", or null (not asked yet). */
    summarySource: null,

    // ---------- debug: bench, invariants, report, commands ----------
    bench(n = 120) {
      const out = rt.call("bench", n);
      debug.bench = out ? { at: Date.now(), n, ...out } : debug.bench;
      return out;
    },
    checkInvariants() {
      const out = rt.call("checkInvariants");
      debug.invariants = out ? { at: Date.now(), ...out } : debug.invariants;
      return out;
    },
    setDebug(open) {
      rt.debugOpen = Boolean(open);
      writeStored(DEBUG_KEY, rt.debugOpen, "session");
      if (rt.debugOpen) rt.startDebugLoops(); else rt.stopDebugLoops();
      rt.emit();
    },
    startDebugLoops() {
      if (loops || !rt.debugOpen) return;
      let handled = null;
      let busy = false;
      const tick = async () => {
        if (busy) return;
        busy = true;
        try {
          const res = await fetch(COMMAND_URL, { credentials: "same-origin", cache: "no-store" });
          if (!res.ok) return;
          const cmd = await res.json();
          if (!cmd?.nonce || cmd.nonce === handled) return;
          handled = cmd.nonce;
          if (typeof cmd.at === "number" && cmd.at < debug.loadedAt) return; // written before this page booted
          rt.runCommand(cmd);
        } catch { /* no host route */ } finally { busy = false; }
      };
      loops = { report: setInterval(() => rt.report(false), 3000), command: setInterval(tick, 3000) };
      rt.report(true);
      tick();
    },
    stopDebugLoops() {
      if (!loops) return;
      clearInterval(loops.report);
      clearInterval(loops.command);
      loops = null;
    },
    runCommand(cmd) {
      debug.commands.push({ nonce: cmd.nonce, action: cmd.action, at: Date.now() });
      if (debug.commands.length > 20) debug.commands.shift();
      rt.log("command", { action: cmd.action });
      switch (cmd.action) {
        case "open": ctx.layout?.selectPanel(PANEL_ID); break;
        case "close": ctx.layout?.selectPanel(null); break;
        case "bench":
          // synchronous render + readback: works even while the window is hidden
          rt.loadEngine().then(() => { rt.bench(cmd.n ?? 120); rt.report(true); }, (err) => rt.fail("bench", err));
          break;
        case "report": rt.report(true); break;
        // conversation windows, for checks without clicking: { action: "chat", id } / "chat-close" (id: that one) / "sidebar"
        case "chat": { // a given id, else the person who needs you most, else the most recent one outside
          const w = rt.world;
          const id = typeof cmd.id === "string" ? cmd.id : w?.inbox[0]?.sessionId ?? w?.people.filter((p) => !p.sub).sort((a, b) => b.updatedAt - a.updatedAt)[0]?.id;
          if (id) rt.openSession(id);
          break;
        }
        case "chat-close": rt.closeChat(typeof cmd.id === "string" ? cmd.id : undefined); break;
        case "sidebar": rt.toggleSidebar(); break;
        default: rt.fail("command", `unknown action ${cmd.action}`);
      }
    },
    /** Counts and ids only: no titles, paths or message contents leave the page. */
    reportBody() {
      const w = rt.world;
      return {
        clientBuild: CLIENT_BUILD, loadedAt: debug.loadedAt, at: Date.now(),
        visibility: document.visibilityState, focused: document.hasFocus(),
        viewport: [window.innerWidth, window.innerHeight], dpr: window.devicePixelRatio,
        chunk: rt.chunk, engine: rt.call("stats"), mounted: rt.mounted, mounts: debug.mounts, unmounts: debug.unmounts,
        world: w ? { stats: w.stats, counts: w.counts, islands: w.islands.length, people: w.people.length, empty: w.empty, attention: w.attention, cold: w.coldIds.length } : null,
        inbox: w ? w.inbox.map((it) => ({ sessionId: it.sessionId, kind: it.kind, answerable: it.answerable })) : [],
        selection: rt.selection, dayMode: rt.dayMode, pulse: rt.pulse, summaries: Object.keys(rt.summaries).length,
        chat: {
          embed: rt.canEmbed(), mode: rt.chatMode, id: rt.chat?.id ?? null, at: rt.chat?.at ?? null,
          windows: rt.chats.map((w) => ({ id: w.id, min: w.min, max: w.max, rect: w.rect, error: Boolean(w.error) })),
          dockPx: document.querySelector(".dpl-cw.docked:not([hidden])")?.getBoundingClientRect().width ?? 0,
        },
        look: { ...rt.look, packs: rt.packs.models.map((m) => m.id), anims: rt.packs.anims.map((a) => a.id), packErrors: rt.packs.errors, listState: rt.packs.state },
        answers: debug.answers, refresh: debug.refresh, bench: debug.bench, invariants: debug.invariants, turned: debug.turned,
        commands: debug.commands, events: debug.events.slice(-40), errors: debug.errors, crash: debug.crash ?? null,
      };
    },
    async report(force) {
      if (!force && !rt.debugOpen) return;
      debug.reports++;
      debug.lastReportAt = Date.now();
      try {
        let body;
        try { body = rt.reportBody(); } catch (err) { body = { clientBuild: CLIENT_BUILD, at: Date.now(), errors: debug.errors, crash: debug.crash ?? null, bodyError: msg(err) }; }
        await fetch(REPORT_URL, {
          method: "POST", credentials: "same-origin",
          headers: { "content-type": "application/json" }, body: JSON.stringify(body),
        });
      } catch { /* host half missing: the panel still shows everything */ }
    },
  };

  /** window.__dshPlanet: thin, null-safe passthroughs for the console and screenshot scripts. */
  rt.api = {
    /** make the page throw for the next ms milliseconds (tests the crash guard, Crash.jsx) */
    crashTest(ms = 1000) { rt.crashUntil = Date.now() + ms; rt.emit(); return ms; },
    get engine() { return rt.engine; },
    get world() { return rt.world; },
    get selection() { return rt.selection; },
    select(sel) {
      if (typeof sel === "string") {
        const w = rt.world;
        sel = w && indexOf(w).islandById.has(sel) ? { kind: "island", islandId: sel } : { kind: "person", id: sel };
      }
      rt.select(sel ?? null);
      return rt.selection;
    },
    focus: (id) => rt.focus(id),
    setHour: (h) => rt.call("setHour", h),
    setDayMode: (m) => rt.setDayMode(m),
    fastForward: (s) => rt.call("fastForward", s),
    checkInvariants: () => rt.checkInvariants(),
    bench: (n) => rt.bench(n),
    stats: () => rt.call("stats"),
    overview: () => rt.overview(),
    turnTo: (id, opts) => rt.turnTo(id, opts),
    /** plugins' planets (docs/mod-api.md 「多星球」): the list, the one shown, and going to one */
    planets: () => rt.world?.planets ?? [],
    planet: () => rt.world?.planetId ?? "home",
    goPlanet: (id) => goPlanet(rt, id),
    debug: (open) => rt.setDebug(open ?? !rt.debugOpen),
    /** what went wrong lately (rt.fail): dev pages and screenshots */
    get errors() { return debug.errors.slice(); },
    /**
     * Automation for tools/perf/perf.mjs, which drives DSH over the DevTools protocol: open or close
     * the planet page, find or make a project for a folder, start a conversation there and send it
     * text, archive it. Plain data in and out; a refusal throws with DSH's message.
     */
    auto: {
      open() { ctx.layout?.selectPanel(PANEL_ID); return true; },
      close() { ctx.layout?.selectPanel(null); return true; },
      get mounted() { return rt.mounted; },
      get build() { return CLIENT_BUILD; },
      /** 省电 mode ("auto" | "smooth" | "saver"; saved like the launcher's switch): sets it when given, returns the one before */
      power(mode) {
        const old = rt.powerMode ?? "auto";
        if (mode) rt.setPowerMode?.(mode);
        return old;
      },
      projects: () => (rt.wsSnapshot?.items ?? []).map((w) => ({ workspaceId: w.workspaceId, path: w.path, title: w.title, sessions: w.sessionIds?.length ?? 0 })),
      newProject: (path) => rt.newProject(path),
      removeProject: (workspaceId) => rt.removeProject(workspaceId),
      async newSession(workspaceId) {
        if (typeof ctx.sessions?.create !== "function") throw new Error("this DSH cannot start a conversation from a plugin");
        const r = await ctx.sessions.create({ workspaceId });
        const id = typeof r === "string" ? r : r?.ok ? r.value?.sessionId ?? null : null;
        if (!id) throw new Error(r?.error?.message ?? "DSH gave no conversation id");
        return id;
      },
      async send(id, text, mode = "queue") {
        // (as DSH's composer sends: dsh-client-ui-conversation → session.prompt(content, mode))
        const r = await ctx.sessions.using(id, { source: "workspaceOperation" }, (ref) => ref.binding.session.prompt([{ type: "text", text: String(text) }], mode));
        if (r && r.ok === false) throw new Error(r.error?.message ?? "DSH refused the message");
        return true;
      },
      archive: (id) => rt.archiveSession(id, { stop: true }),
    },
    /** Character packs: the list, the current choice, and switching (as if picked in the UI). */
    packs: () => rt.packs,
    look: () => rt.look,
    setPack: (id) => rt.choosePack(id),
    setAnims: (id) => rt.chooseAnims(id),
    /**
     * Conversation windows: open a session in one (or DSH's page when embedding is not possible),
     * close one (no id: the front one), focus / minimize / maximize, and what is open.
     */
    openChat: (id) => rt.openSession(id),
    closeChat: (id) => rt.closeChat(id),
    focusChat: (id) => rt.focusChat(id),
    minimizeChat: (id) => rt.minimizeChat(id),
    maxChat: (id) => rt.toggleMaxChat(id),
    /** How many conversation windows at once (1–4, remembered); no argument: the current limit. */
    setChatRect: (id, rect) => rt.setChatRect(id, rect),
    chatLimit: (n) => (n === undefined ? rt.chatLimit : rt.setChatLimit(n)),
    get chat() { return rt.chat ? { id: rt.chat.id, at: rt.chat.at } : null; },
    get chats() { return rt.chats.map((w) => ({ id: w.id, at: w.at, min: w.min, max: w.max, rect: w.rect, error: w.error ?? null })); },
    get chatMode() { return rt.chatMode; },
    /** The M key: minimize all conversation windows, or bring them all back. */
    toggleChats: () => rt.toggleAllChats(),
    /** 找人's conversation-content search, as the finder runs it: (query) → the outcome. */
    search: (query) => rt.searchContent(query),
    /** 在 DSH 里看文件 / 开终端: (id, "files" | "terminal") → { ok, tries } once the tab is open (or not). */
    openDshTab: (id, kind) => rt.openInDshTab(id, kind),
    /** The top bar's counters, as if clicked: "working" | "waiting" | "error" | "done". */
    jump: (state) => rt.cycleState(state),
    /** Names: the table, and renaming (as from the UI). */
    get names() { return rt.names; },
    rename: (id, name) => rt.renamePerson(id, name),
    /** Planet settings (free agents, population floor, auto preset, free camera). */
    get settings() { return rt.settings; },
    setSettings: (patch) => rt.setSettings(patch),
    get freeCamera() { return Boolean(rt.settings?.freeCamera); },
    setFreeCamera: (on) => rt.setFreeCamera(on),
    toggleFreeCamera: () => rt.toggleFreeCamera(),
    cameraState: () => rt.call("cameraState"),
    /** M5a inspect & build hooks (for console & visual QA scripts). */
    setMode: (mode, opts) => setInteractMode(rt, mode, opts),
    selectBuildModel: (item) => selectBuildModel(rt, item),
    rotateBuild: (step) => rotateActive(rt, step),
    deleteBuilding: (islandId, building) => deleteBuilding(rt, islandId, building),
    undoBlueprint: (id) => rt.undoBlueprint(id),
    buildingsOf: (islandId) => rt.call("buildingsOf", islandId) ?? [],
    hoverLocal: (islandId, x, z) => rt.call("hoverLocal", islandId, x, z),
  };

  return rt;
}

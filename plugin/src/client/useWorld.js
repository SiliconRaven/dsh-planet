// DSH stores → World (src/model), plus the clock and agent-pulse one-line summaries.
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { buildWorld } from "../model/index.js";
import { windowsUi } from "../model/paths.js";
import { withMods } from "./modWorld.js";
import { withBlueprints, withGrowthPreview } from "./blueprintWorld.js";
import { withLocalEdits } from "./bpEdit.js";
import { laidOut } from "./continentMode.js";
import { onPlanet } from "../model/planets.js";
import { hud } from "./hudStore.js";

const all = (s) => s;
const PULSE_MS = 3000;
const PULSE_SLOW_MS = 30000;

export function useNow(ms) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

const WINDOWS_UI = windowsUi();

/** A store is "pending" until its first pull (dsh-api-*-controller phase: pending → ready). */
const settled = (snap) => snap == null || snap.phase !== "pending";

function sameMap(a, b) {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) if (a[k] !== b[k]) return false;
  return true;
}

/**
 * Ask agent-pulse for one-line summaries while the panel is mounted (docs/M3a-game.md §4): the people
 * at work every 3 s (their bubble follows what they do), everyone else outside every 30 s (the bubbles
 * of those who report back, are in trouble, ask you something or are idle). Each lane keeps its own
 * part of rt.summaryParts; the bubbles read the merge. 404 = agent-pulse is not installed: stop for
 * the rest of this page's life, quietly.
 */
function usePulseSummaries(rt, lane, key, ms, setSummaries) {
  useEffect(() => {
    rt.summaryParts ??= {};
    const publish = (part) => {
      rt.summaryParts[lane] = part;
      const merged = { ...(rt.summaryParts.slow ?? {}), ...(rt.summaryParts.fast ?? {}) };
      if (!sameMap(merged, rt.summaries)) { rt.summaries = merged; setSummaries(merged); }
    };
    if (!key || rt.pulse === "missing") {
      if (lane === "fast" && rt.pulse !== "missing") rt.setPulse("off");
      publish({});
      return undefined;
    }
    const ids = key.split(",");
    let stopped = false;
    let timer = null;
    const prev = rt.summaryParts[lane] ?? {};
    const keep = {};
    for (const id of ids) if (prev[id]) keep[id] = prev[id];
    publish(keep);
    const tick = async () => {
      try {
        // this plugin's own summaries first (docs/M3b-world.md §8.1); agent-pulse's until DSH has been
        // restarted with the new host half; both missing: the bubbles use the rule lines
        const q = encodeURIComponent(ids.join(","));
        let res = null, own = false;
        if (rt.summarySource !== "agent-pulse") {
          res = await fetch(`/api/dsh-planet/summaries?ids=${q}`, { credentials: "same-origin" });
          own = res.status !== 404;
          if (!own) rt.summarySource = "agent-pulse";
          else rt.summarySource = "own";
        }
        if (!own) res = await fetch(`/api/agent-pulse/latest?ids=${q}`, { credentials: "same-origin" });
        if (stopped) return;
        if (res.status === 404) {
          rt.setPulse("missing");
          stopped = true;
          clearInterval(timer);
          return;
        }
        if (!res.ok) { rt.setPulse("error"); return; }
        const body = await res.json();
        if (stopped) return;
        const next = {};
        for (const id of ids) {
          const it = body?.items?.[id];
          const text = own ? it?.text : it?.summary?.text;
          if (typeof text === "string" && text.trim()) next[id] = text.trim();
        }
        rt.setPulse("polling");
        publish(next);
      } catch {
        if (!stopped) rt.setPulse("error");
      }
    };
    tick();
    timer = setInterval(tick, ms);
    return () => { stopped = true; clearInterval(timer); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * Project sizes (an island's size, docs/M3b-world.md §13): the host counts the files of each project
 * folder (GET /api/dsh-planet/project-size), every 10 minutes while the panel is open. A count that
 * fails keeps the last good one; 404 (the host half is older than this, DSH not restarted yet) or no
 * count at all: the island is sized by its conversations.
 */
const SIZE_MS = 10 * 60 * 1000;
function useProjectSizes(rt, wanted, setSizes) {
  useEffect(() => {
    if (!wanted) return undefined;
    const pairs = wanted.split("\n").map((l) => { const k = l.indexOf("\t"); return [l.slice(0, k), l.slice(k + 1)]; });
    let stopped = false;
    const tick = async () => {
      const out = {};
      try {
        const q = encodeURIComponent(JSON.stringify(pairs.map(([, path]) => path)));
        const res = await fetch(`/api/dsh-planet/project-size?paths=${q}`, { credentials: "same-origin" });
        if (stopped) return;
        const body = res.ok ? await res.json() : null;
        for (const [id, path] of pairs) {
          const it = body?.sizes?.[path];
          out[id] = !res.ok ? { error: res.status === 404 ? "restart" : "failed" } : it && Number.isFinite(it.files) ? { files: it.files, capped: !!it.capped, source: it.source ?? "folder" } : { error: it?.error ?? "failed" };
        }
      } catch {
        for (const [id] of pairs) out[id] = { error: "failed" };
      }
      if (stopped) return;
      // (a failed count keeps the last good one: the island does not shrink back meanwhile)
      for (const [id, got] of Object.entries(out)) {
        if (got.error && got.error !== "unreachable" && Number.isFinite(rt.projectSizes[id]?.files)) out[id] = rt.projectSizes[id];
      }
      const next = { ...rt.projectSizes, ...out };
      if (JSON.stringify(next) === JSON.stringify(rt.projectSizes)) return;
      rt.saveProjectSizes(next);
      setSizes(next);
    };
    tick();
    const timer = setInterval(tick, SIZE_MS);
    return () => { stopped = true; clearInterval(timer); };
  }, [wanted]); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * Growth of conversations older than the plugin (lib/host-history.js, 2026-11-28): DSH never ran our
 * projection over a conversation nobody opened since the plugin came, so the host folds its saved log in
 * the background. Asked again every 15 s while the host still has some to fold, else every 10 minutes.
 * 404 (the host half is older, DSH not restarted yet): those islands grow by what they have.
 */
const HISTORY_MS = 10 * 60 * 1000;
const HISTORY_BUSY_MS = 15 * 1000;
function useHistoryTotals(rt, wanted, setTotals) {
  useEffect(() => {
    if (!wanted) return undefined;
    const ids = wanted.split(",");
    let stopped = false, timer = null;
    const tick = async () => {
      let pending = 0;
      try {
        const res = await fetch("/api/dsh-planet/history-totals", {
          method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids }),
        });
        if (stopped) return;
        if (res.ok) {
          const body = await res.json();
          pending = Number(body?.pending) || 0;
          const got = body?.totals && typeof body.totals === "object" ? body.totals : {};
          const next = { ...rt.historyTotals };
          let changed = false;
          for (const [id, t] of Object.entries(got)) {
            if (t && Number.isFinite(t.outTokens) && JSON.stringify(next[id]) !== JSON.stringify(t)) { next[id] = t; changed = true; }
          }
          if (changed) { rt.saveHistoryTotals(next); setTotals(next); }
        }
      } catch { /* the host is busy or unreachable: asked again later */ }
      if (!stopped) timer = setTimeout(tick, pending > 0 ? HISTORY_BUSY_MS : HISTORY_MS);
    };
    tick();
    return () => { stopped = true; clearTimeout(timer); };
  }, [wanted]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** The island the camera looks at (null in the overview), checked once a second: it sends a few more people out. */
function useFocusedIsland(rt) {
  const [id, setId] = useState(null);
  useEffect(() => {
    const read = () => {
      let v = null;
      try { v = rt.call?.("isZoomed") ? rt.call("focusedIslandId") ?? null : null; } catch { v = null; }
      setId((old) => (old === v ? old : v));
    };
    read();
    const timer = setInterval(read, 1000);
    return () => clearInterval(timer);
  }, [rt]);
  return id;
}

export function usePlanetWorld(props, rt) {
  const ws = props.useWorkspaces ? props.useWorkspaces(all) : null;
  rt.wsSnapshot = ws; // pinned sessions for the person card (置顶 / 取消置顶)
  const ss = props.useSessions ? props.useSessions(all) : null;
  const status = props.useSessionStatus ? props.useSessionStatus(all) : null;
  const now = useNow(60000);
  const [summaries, setSummaries] = useState(() => rt.summaries);
  const names = rt.names; // a new object whenever someone is renamed
  const namePool = rt.customNamePool?.names ?? null; // a new array whenever a custom name list is uploaded or cleared
  const islandStyles = rt.islandStyles; // a new object whenever an island gets a makeover
  const islandGrowth = rt.islandGrowth; // … or its development setting changes
  const settings = rt.settings; // … or free-agent / population-floor settings change
  const [projectSizes, setProjectSizes] = useState(() => rt.projectSizes);
  const [historyTotals, setHistoryTotals] = useState(() => rt.historyTotals);
  const focusIslandId = useFocusedIsland(rt);
  // the planets other plugins declared (docs/mod-api.md 「多星球」): only a real change rebuilds the world
  const planetsKey = JSON.stringify(rt.mods?.planets ?? []);
  const modPlanets = useMemo(() => rt.mods?.planets ?? [], [planetsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const world = useMemo(() => buildWorld({
    workspaces: ws, sessions: ss, status, now,
    slotMemory: rt.getSlots(), dirMemory: rt.getDirs(), freeAgentMemory: rt.getFreeAgents?.() ?? {},
    summaries, resolveText: rt.resolveText, names, namePool, islandStyles,
    islandGrowth, projectSizes, historyTotals, focusIslandId, settings, windowsHost: WINDOWS_UI, modPlanets,
  }), [ws, ss, status, now, summaries, names, namePool, islandStyles, islandGrowth, projectSizes, historyTotals, focusIslandId, settings, modPlanets]); // eslint-disable-line react-hooks/exhaustive-deps
  // every island's project folder (id TAB path, one per line): its size is the island's
  const sizeKey = world.islands.filter((i) => i.path && (i.kind === "workspace" || i.kind === "auto"))
    .map((i) => `${i.id}\t${i.path}`).sort().join("\n");
  useProjectSizes(rt, sizeKey, setProjectSizes);
  // conversations whose growth our projection does not count yet: the host folds them (useHistoryTotals)
  const historyKey = useMemo(() => [...(world.needHistory ?? [])].sort().slice(0, 600).join(","), [world.needHistory]);
  useHistoryTotals(rt, historyKey, setHistoryTotals);
  const working = world.byState.working.slice(0, 100);
  usePulseSummaries(rt, "fast", working.join(","), PULSE_MS, setSummaries);
  // everyone else with a bubble: outside (not at work, not an apprentice), plus those who need you
  const busy = new Set(working);
  const rest = [];
  for (const p of world.people) if (!p.sub && !p.free && !busy.has(p.id)) rest.push(p.id);
  for (const k of ["waiting", "error", "done"]) for (const id of world.byState[k]) if (!rest.includes(id)) rest.push(id);
  usePulseSummaries(rt, "slow", rest.slice(0, 80).sort().join(","), PULSE_SLOW_MS, setSummaries);
  // what other plugins sent (bubbles, badge chips, island notes) over the model's world (decision 64)
  const mods = rt.mods;
  // … and the islands' blueprints over that (blueprintWorld.js: their style, their rev for the card)
  // (the player's unsaved edits over the host's; an AI draft shown as a preview unless hidden)
  const bps = rt.blueprints;
  const local = rt.bpLocal;
  const hidePreview = rt.hidePreview;
  const growthPreview = rt.growthPreview;
  const shown = useMemo(
    () => withGrowthPreview(withBlueprints(withMods(world, mods), withLocalEdits(bps, local), { hidePreview }), growthPreview),
    [world, mods, bps, local, hidePreview, growthPreview],
  );
  const ready = settled(ws) && settled(ss);
  // … on the planet looked at (model/planets.js: its islands and people; the roster and the rest stay whole) …
  const planetId = hud(rt).planet;
  const view = useMemo(() => onPlanet(shown, planetId), [shown, planetId]);
  // … and laid out as islands or on continents (星球布局, settings.js; continentMode.js)
  const mode = settings?.planetLayout, cap = settings?.continentCap;
  const geo = useMemo(() => laidOut(view, { mode, cap, save: ready }), [view, mode, cap, ready]);
  return { world: geo, now, ready };
}

/** The panel's own size (not the window's): DSH's sidebar and other panes take the rest. */
export function usePanelSize(ref) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      const r = el.getBoundingClientRect();
      const w = Math.round(r.width);
      const h = Math.round(r.height);
      setSize((s) => (s.w === w && s.h === h ? s : { w, h }));
    };
    measure();
    if (typeof ResizeObserver !== "function") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return size;
}

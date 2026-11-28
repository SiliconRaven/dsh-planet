/**
 * dsh-planet — Client half (M0 probe build).
 *
 * Hand-written factory (no bundler for this file; tools/build.mjs only stamps CLIENT_BUILD).
 * three.js and the scene live in ./client.three.js and are loaded with require.async the
 * first time the planet panel opens (dsh-client-modules/lib/client.js:842-877).
 *
 * Contracts relied on (DSH 0.2.1-rc.2, see docs/research/R1-3d-integration.md):
 * - `main` keyed panel + `sidebar.panellist` icon (dsh-client-ui-schedule/lib/client.js:7473-7490);
 *   the panel is unmounted on every switch, so the engine is kept outside React.
 * - Standard root hooks useWorkspaces / useSessions / useSessionStatus reach slot components.
 * - pendingInteraction.answer('allowed-once' | 'rejected') (dsh-client-ui-approval/lib/client.js:60-69).
 * - Error state and live tool come from dsh-agent-pulse's `agentPulse` projection.
 *
 * Everything the probe observes is mirrored to window.__dshPlanetProbe and POSTed to
 * /api/dsh-planet/probe/report (no titles or message contents are sent).
 */
window.__ModuleLoader__.load({
  id: "dsh-planet",
  factory(require) {
    const React = require("react");
    const h = React.createElement;
    const { useEffect, useMemo, useRef, useState, useSyncExternalStore } = React;

    const CLIENT_BUILD = "20261124-131053";
    const PANEL_ID = "dsh-planet";
    const DAY = 86400000;

    // ---------- probe state (lives outside React) ----------
    const probe = {
      clientBuild: CLIENT_BUILD, loadedAt: Date.now(), chunk: { state: "idle" },
      mounts: 0, unmounts: 0, panelMounted: false, data: null, pending: [], approvals: [],
      autotest: null, refresh: null, commands: [], events: [], errors: [],
    };
    window.__dshPlanetProbe = probe;
    let version = 0;
    let dirty = true;
    const listeners = new Set();
    const bump = () => { version++; dirty = true; for (const l of listeners) l(); };
    const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
    const useProbe = () => useSyncExternalStore(subscribe, () => version);
    const log = (type, extra) => {
      probe.events.push({ type, at: Date.now(), ...extra });
      if (probe.events.length > 60) probe.events.splice(0, probe.events.length - 60);
      bump();
    };
    const fail = (where, err) => {
      probe.errors.push({ where, message: String(err?.message ?? err), at: Date.now() });
      if (probe.errors.length > 20) probe.errors.shift();
      bump();
    };
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    async function waitFor(test, ms) {
      const end = Date.now() + ms;
      while (Date.now() < end) { if (test()) return true; await sleep(50); }
      return test();
    }

    let services = null; // { layout, uiWorkspace, sessions }
    let engine = null;
    let enginePromise = null;
    let current = null; // latest model built by the mounted panel
    let selectedId = null;
    // console helpers (devtools / harness only)
    probe.debug = {
      stats: () => engine?.stats() ?? null,
      bench: (n) => engine?.bench(n) ?? null,
      setStress: (k) => engine?.setStress(k),
      screenOf: (id) => engine?.screenOf(id) ?? null,
      people: () => current?.people.map((p) => ({ id: p.id, state: p.state, island: p.island })) ?? [],
      autotest: () => autotest(),
      refreshCold: (n) => refreshCold(n),
    };

    // ---------- the three.js chunk ----------
    function chunkResource() {
      const entries = performance.getEntriesByType("resource").filter((r) => r.name.includes("dsh-planet/client.three.js"));
      const e = entries[entries.length - 1];
      // dsh-app:// responses may not produce Resource Timing entries; the <script> src still shows the rev
      const script = [...document.scripts].reverse().find((s) => s.src.includes("dsh-planet/client.three.js"));
      if (!e && !script) return null;
      return {
        url: (e?.name ?? script.src).replace(/^.*?\/plugins\//, "plugins/"),
        transferSize: e?.transferSize ?? null, decodedBodySize: e?.decodedBodySize ?? null,
        durationMs: e ? Math.round(e.duration) : null, fromCache: e ? e.transferSize === 0 && e.decodedBodySize > 0 : null,
      };
    }

    function loadEngine() {
      if (enginePromise) return enginePromise;
      const t0 = performance.now();
      probe.chunk = { state: "loading", requestedAt: Date.now() };
      bump();
      enginePromise = require.async("./client.three.js").then((mod) => {
        const t1 = performance.now();
        engine = mod.createPlanet({
          onPick: (id) => { selectedId = id; bump(); },
          onEvent: (e) => log("engine:" + e.type),
        });
        probe.chunk = {
          state: "ready", loadMs: Math.round(t1 - t0), createMs: Math.round(performance.now() - t1),
          buildId: mod.BUILD_ID, matchesClient: mod.BUILD_ID === CLIENT_BUILD, resource: chunkResource(),
        };
        log("chunk-ready");
        return engine;
      }, (err) => {
        probe.chunk = { state: "error", error: String(err?.message ?? err) };
        enginePromise = null;
        fail("chunk", err);
        throw err;
      });
      return enginePromise;
    }

    // ---------- data model ----------
    const isWslPath = (p) => typeof p === "string" && p.startsWith("/");
    const titleOf = (row, id) => row?.displayTitle || row?.title || `会话 ${String(id).slice(0, 6)}`;
    const basename = (p) => String(p ?? "").split(/[\\/]/).filter(Boolean).pop() ?? "";

    function emptyStats() {
      return {
        workspaces: 0, wslWorkspaces: 0, listed: 0, byIdRows: 0, statusEntries: 0, archivedIds: 0,
        people: 0, topLevel: 0, subagentsTotal: 0, subagentsListed: 0, subagentsShown: 0, forks: 0,
        notListed: 0, archivedSkipped: 0, blank: 0, unassigned: 0, unassignedWsl: 0,
        unassignedDistinctCwd: 0, unassignedCwdGroups: 0,
        wslByCwd: 0, wslByWorkspace: 0, wslMismatch: 0, cwdMissing: 0,
        states: { working: 0, waiting: 0, error: 0, done: 0, idle: 0 },
        age: { d1: 0, d7: 0, d30: 0, older: 0 }, pendingKinds: {},
        proj: { entries: 0, states: {}, withPulse: 0, withLiveTool: 0, lastError: 0, running: 0, runningWithPulse: 0 },
        rowKeys: [], sessionsPhase: null, workspacesPhase: null,
      };
    }

    function buildModel(ws, ss, status) {
      const stats = emptyStats();
      const items = Array.isArray(ws?.items) ? [...ws.items] : [];
      items.sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
      const archived = new Set(ws?.archivedSessionIds ?? []);
      const byId = ss?.byId ?? {};
      const listed = new Set(ss?.ids ?? []);
      const projections = ss?.projectionsBySession ?? {};
      const statusMap = status instanceof Map ? status : new Map();
      const islandOf = new Map();
      for (const w of items) for (const sid of w.sessionIds ?? []) islandOf.set(sid, w.workspaceId);
      const wsById = new Map(items.map((w) => [w.workspaceId, w]));
      const now = Date.now();
      stats.workspaces = items.length;
      stats.wslWorkspaces = items.filter((w) => isWslPath(w.path)).length;
      stats.listed = listed.size;
      stats.statusEntries = statusMap.size;
      stats.archivedIds = archived.size;
      stats.sessionsPhase = ss?.phase ?? null;
      stats.workspacesPhase = ws?.phase ?? null;

      const entries = Object.entries(byId).filter(([, row]) => row && typeof row === "object");
      stats.byIdRows = entries.length;
      const keys = new Set();
      const included = new Set();
      for (const [id, row] of entries) {
        for (const k of Object.keys(row)) keys.add(k);
        if (row.origin === "subagent") { stats.subagentsTotal++; if (listed.has(id)) stats.subagentsListed++; continue; }
        if (row.parentId) stats.forks++;
        if (!listed.has(id)) { stats.notListed++; continue; }
        if (archived.has(id)) { stats.archivedSkipped++; continue; }
        if (row.blank) { stats.blank++; continue; }
        included.add(id);
      }
      for (const [id, row] of entries) {
        if (row.origin === "subagent" && included.has(row.parentId)) included.add(id);
      }
      stats.rowKeys = [...keys].sort();

      const people = [];
      const unassignedCwds = new Set();
      for (const id of included) {
        const row = byId[id];
        const st = statusMap.get(id);
        const pv = projections[id];
        const pulse = pv?.values?.agentPulse ?? null;
        const sub = row.origin === "subagent";
        const island = sub ? (islandOf.get(row.parentId) ?? null) : (islandOf.get(id) ?? null);
        const running = (st?.running ?? row.running) === true;
        const pi = st?.pendingInteraction ?? null;
        let state = "idle";
        if (pi) state = "waiting";
        else if (running) state = "working";
        else if (pulse?.lastEnd?.kind === "error") state = "error";
        else if (st?.completionUnread) state = "done";
        stats.states[state]++;
        const age = now - (row.updatedAt ?? 0);
        stats.age[age < DAY ? "d1" : age < 7 * DAY ? "d7" : age < 30 * DAY ? "d30" : "older"]++;
        if (sub) stats.subagentsShown++; else stats.topLevel++;
        if (!sub && island === null) {
          stats.unassigned++;
          if (isWslPath(row.cwd)) stats.unassignedWsl++;
          unassignedCwds.add(String(row.cwd ?? ""));
        }
        const wsRow = island ? wsById.get(island) : null;
        const cwdWsl = isWslPath(row.cwd);
        if (row.cwd == null) stats.cwdMissing++;
        if (cwdWsl) stats.wslByCwd++;
        if (wsRow && isWslPath(wsRow.path)) {
          stats.wslByWorkspace++;
          if (row.cwd != null && !cwdWsl) stats.wslMismatch++;
        } else if (wsRow && cwdWsl) stats.wslMismatch++;
        if (pv) stats.proj.entries++;
        if (pv?.state) stats.proj.states[pv.state] = (stats.proj.states[pv.state] ?? 0) + 1;
        if (pulse) {
          stats.proj.withPulse++;
          if (pulse.live?.tool) stats.proj.withLiveTool++;
          if (pulse.lastEnd?.kind === "error") stats.proj.lastError++;
        }
        if (running) { stats.proj.running++; if (pulse) stats.proj.runningWithPulse++; }
        people.push({
          id, island, parent: sub ? row.parentId : null, sub, state, running, hasPulse: Boolean(pulse),
          tool: pulse?.live?.tool ?? null, target: pulse?.live?.target ?? null,
          title: titleOf(row, id), updatedAt: row.updatedAt ?? 0, cwd: row.cwd ?? null,
        });
      }
      people.sort((a, b) => b.updatedAt - a.updatedAt);
      stats.people = people.length;
      stats.unassignedDistinctCwd = unassignedCwds.size;
      // how a "workspace from cwd" fallback would group the raft: by last path segment
      stats.unassignedCwdGroups = new Set([...unassignedCwds].map((p) => basename(p))).size;

      const pending = [];
      for (const [id, st] of statusMap) {
        const pi = st?.pendingInteraction;
        if (!pi) continue;
        pending.push({ id, kind: pi.kind, p: pi, shown: included.has(id), title: titleOf(byId[id], id) });
        stats.pendingKinds[pi.kind] = (stats.pendingKinds[pi.kind] ?? 0) + 1;
      }

      const counts = new Map();
      for (const p of people) { const k = p.island ?? "__raft"; counts.set(k, (counts.get(k) ?? 0) + 1); }
      const islands = items.map((w) => ({
        id: w.workspaceId, title: w.title || basename(w.path) || "工作区", wsl: isWslPath(w.path), count: counts.get(w.workspaceId) ?? 0,
      }));
      if (counts.get("__raft")) islands.push({ id: "__raft", title: "未归组", wsl: false, raft: true, count: counts.get("__raft") });
      const islandTitle = new Map(islands.map((i) => [i.id, i.title]));

      return {
        scene: {
          islands,
          people: people.map((p) => ({ id: p.id, island: p.island ?? "__raft", parent: p.parent, state: p.state })),
        },
        people, pending, stats, islandTitle,
      };
    }

    // ---------- approvals ----------
    async function answer(entry, decision) {
      const rec = { sessionId: entry.id, kind: entry.kind, decision, at: Date.now(), result: "pending", settledMs: null, resumedMs: null };
      probe.approvals.push(rec);
      if (probe.approvals.length > 10) probe.approvals.shift();
      log("answer", { kind: entry.kind, decision });
      try {
        await entry.p.answer(decision);
        rec.result = "ok";
        rec.settledMs = Date.now() - rec.at;
        if (current) observeApprovals(current);
      } catch (err) {
        rec.result = "error: " + String(err?.message ?? err);
        fail("answer", err);
      }
      bump();
      report(true);
    }

    function observeApprovals(model) {
      for (const rec of probe.approvals) {
        // "pending" too: the session may resume before answer()'s promise settles
        if (rec.resumedMs !== null || rec.result.startsWith("error") || rec.decision !== "allowed-once") continue;
        const person = model.people.find((p) => p.id === rec.sessionId);
        const stillPending = model.pending.some((p) => p.id === rec.sessionId && p.kind === rec.kind);
        if (person && person.running && !stillPending) {
          rec.resumedMs = Date.now() - rec.at;
          log("approval-resumed", { ms: rec.resumedMs });
        }
      }
    }

    // ---------- cold projections ----------
    async function refreshCold(limit = 20) {
      if (!current || typeof services?.sessions?.refreshProjections !== "function") {
        probe.refresh = { error: "no model or no sessions.refreshProjections" };
        bump();
        return;
      }
      const ids = current.people.filter((p) => !p.hasPulse && !p.sub).slice(0, limit).map((p) => p.id);
      const before = current.stats.proj.withPulse;
      probe.refresh = { running: true, requested: ids.length, startedAt: Date.now(), withPulseBefore: before };
      bump();
      const t0 = performance.now();
      const results = await Promise.allSettled(ids.map((id) => services.sessions.refreshProjections(id)));
      const totalMs = Math.round(performance.now() - t0);
      await sleep(400);
      probe.refresh = {
        running: false, requested: ids.length,
        ok: results.filter((r) => r.status === "fulfilled").length,
        failed: results.filter((r) => r.status === "rejected").length,
        firstError: results.find((r) => r.status === "rejected")?.reason?.message ?? null,
        totalMs, withPulseBefore: before, withPulseAfter: current.stats.proj.withPulse, at: Date.now(),
      };
      log("refresh-cold", { requested: ids.length, totalMs });
      report(true);
    }

    // ---------- self test (items 1–3) ----------
    async function autotest() {
      if (probe.autotest?.running) return;
      if (!services?.layout) return;
      const r = { running: true, startedAt: Date.now(), visibility: document.visibilityState, focused: document.hasFocus(), steps: [] };
      probe.autotest = r;
      const step = (name, data) => { r.steps.push({ name, at: Date.now() - r.startedAt, ...data }); bump(); };
      try {
        services.layout.selectPanel(PANEL_ID);
        const e = await loadEngine();
        await waitFor(() => e.stats().attached && e.stats().frames > 10, 6000);
        const s0 = e.stats();
        step("open", { attached: s0.attached, frames: s0.frames, created: s0.created, serial: s0.serial, gpu: s0.gpu, size: s0.size, pixelRatio: s0.pixelRatio });
        const f0 = s0.frames;
        await sleep(3000);
        const s1 = e.stats();
        step("natural-3s", { frames: s1.frames - f0, cpuMs: s1.cpuMs, cpuP95: s1.cpuP95, intervalMs: s1.intervalMs, fps: s1.fps, calls: s1.calls, triangles: s1.triangles, people: s1.people });
        step("bench", e.bench(120));
        e.setStress(10);
        step("bench-x10", e.bench(60));
        e.setStress(1);
        services.layout.selectPanel(null);
        await sleep(200);
        const a0 = e.stats();
        await sleep(2000);
        const a1 = e.stats();
        step("away-2s", { attached: a1.attached, running: a1.running, framesWhileAway: a1.frames - a0.frames, framesDetached: a1.framesDetached });
        for (let i = 0; i < 5; i++) {
          services.layout.selectPanel(PANEL_ID);
          await sleep(250);
          services.layout.selectPanel(null);
          await sleep(150);
        }
        services.layout.selectPanel(PANEL_ID);
        await waitFor(() => e.stats().attached && e.stats().running, 3000);
        await sleep(800);
        const b = e.stats();
        step("back", { created: b.created, serial: b.serial, lost: b.lost, isContextLost: b.isContextLost, attaches: b.attaches, detaches: b.detaches, framesSince: b.frames - a1.frames, running: b.running, framesDetached: b.framesDetached });
        r.verdict = {
          chunkLoaded: probe.chunk.state === "ready",
          chunkMatchesClient: probe.chunk.matchesClient === true,
          rendererPersists: b.created === 1 && b.serial === s0.serial && !b.isContextLost && b.lost === 0,
          stopsWhenAway: a1.frames - a0.frames === 0 && !a1.running && a1.framesDetached === 0,
          resumes: b.running && b.frames > a1.frames,
        };
      } catch (err) {
        r.error = String(err?.message ?? err);
        fail("autotest", err);
      }
      r.running = false;
      r.endedAt = Date.now();
      bump();
      report(true);
    }

    // ---------- report & commands ----------
    async function report(force) {
      if (!force && !dirty && !probe.panelMounted) return;
      dirty = false;
      const body = {
        clientBuild: CLIENT_BUILD, loadedAt: probe.loadedAt, at: Date.now(),
        visibility: document.visibilityState, focused: document.hasFocus(),
        viewport: [window.innerWidth, window.innerHeight], dpr: window.devicePixelRatio, userAgent: navigator.userAgent,
        chunk: probe.chunk, engine: engine ? engine.stats() : null,
        mounts: probe.mounts, unmounts: probe.unmounts, panelMounted: probe.panelMounted,
        data: probe.data, pending: probe.pending, approvals: probe.approvals,
        autotest: probe.autotest, refresh: probe.refresh, bench: probe.bench ?? null, commands: probe.commands,
        events: probe.events.slice(-40), errors: probe.errors,
      };
      try {
        await fetch("/api/dsh-planet/probe/report", {
          method: "POST", credentials: "same-origin",
          headers: { "content-type": "application/json" }, body: JSON.stringify(body),
        });
      } catch { /* host half missing: the HUD still works */ }
    }

    function runCommand(cmd) {
      probe.commands.push({ nonce: cmd.nonce, action: cmd.action, at: Date.now() });
      if (probe.commands.length > 20) probe.commands.shift();
      log("command", { action: cmd.action });
      switch (cmd.action) {
        case "open": services?.layout?.selectPanel(PANEL_ID); break;
        case "close": services?.layout?.selectPanel(null); break;
        case "autotest": autotest(); break;
        case "refreshCold": refreshCold(cmd.limit ?? 20); break;
        case "stress": engine?.setStress(cmd.k ?? 1); break;
        case "bench":
          // synchronous render + 1px readback: works even while the window is hidden
          loadEngine().then((e) => {
            const out = { at: Date.now(), visibility: document.visibilityState, normal: e.bench(cmd.n ?? 120) };
            e.setStress(10);
            out.x10 = e.bench(Math.round((cmd.n ?? 120) / 2));
            e.setStress(1);
            probe.bench = out;
            log("bench", { avgMs: out.normal.avgMs });
            report(true);
          }, (err) => fail("bench", err));
          break;
        case "report": report(true); break;
        default: fail("command", `unknown action ${cmd.action}`);
      }
    }

    // ---------- UI ----------
    const STATE_LABEL = { working: "工作中", waiting: "等你", error: "出错", done: "完成", idle: "空闲" };
    const STATE_HEX = { working: "#3b82f6", waiting: "#f59e0b", error: "#ef4444", done: "#22c55e", idle: "#e7e2d8" };
    const KIND_LABEL = { approval: "等你批准", question: "等你回答", "plan-review": "等你审计划" };
    const MARK = { ok: "✓", warn: "!", bad: "✕", wait: "…" };

    const CSS = `
.dpl-root{position:relative;flex:1 1 auto;min-height:0;min-width:0;width:100%;height:100%;overflow:hidden;background:#0a1022;}
.dpl-stage{position:absolute;inset:0;}
.dpl-boot{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#c9d6f5;font:13px/1.4 system-ui,sans-serif;pointer-events:none;}
.dpl-card{position:absolute;box-sizing:border-box;font:12px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;
  color:var(--dsw-alias-label-primary,#e8ecf5);
  background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#151b2e) 90%,transparent);
  border:1px solid var(--dsw-alias-border-l3,rgba(255,255,255,.12));border-radius:12px;
  box-shadow:0 6px 24px rgba(0,0,0,.28);padding:10px 12px;backdrop-filter:blur(6px);}
.dpl-hud{left:12px;top:12px;width:min(372px,calc(100% - 24px));max-height:calc(100% - 24px);overflow:auto;}
.dpl-h{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:6px;}
.dpl-h b{font-size:13px;}
.dpl-sub{color:var(--dsw-alias-label-secondary,#9aa6c2);font-size:11px;}
.dpl-row{display:grid;grid-template-columns:18px 1fr;gap:6px;padding:4px 0;border-top:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.06));}
.dpl-row:first-of-type{border-top:none;}
.dpl-mark{width:16px;height:16px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;color:#fff;margin-top:1px;}
.dpl-mark.ok{background:#22a35a}.dpl-mark.warn{background:#e08a0b}.dpl-mark.bad{background:#d93a3a}.dpl-mark.wait{background:#6b7590}
.dpl-name{font-weight:600;}
.dpl-val{color:var(--dsw-alias-label-secondary,#9aa6c2);word-break:break-word;}
.dpl-btns{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;}
.dpl-btn{font:inherit;font-size:12px;color:var(--dsw-alias-label-primary,#e8ecf5);background:var(--dsw-alias-bg-layer-3,rgba(255,255,255,.08));
  border:1px solid var(--dsw-alias-border-l4,rgba(255,255,255,.16));border-radius:8px;padding:4px 10px;cursor:pointer;}
.dpl-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.14));}
.dpl-btn:disabled{opacity:.5;cursor:default;}
.dpl-btn.primary{background:#2f6fe0;border-color:#2f6fe0;color:#fff;}
.dpl-btn.danger{color:#ff8d8d;}
.dpl-pending{right:12px;top:12px;width:min(300px,calc(100% - 24px));max-height:calc(50% - 24px);overflow:auto;}
.dpl-item{padding:6px 0;border-top:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.06));}
.dpl-item:first-of-type{border-top:none;}
.dpl-title{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.dpl-sel{left:12px;bottom:12px;width:min(320px,calc(100% - 24px));}
.dpl-legend{right:12px;bottom:12px;display:flex;gap:10px;flex-wrap:wrap;padding:6px 10px;}
.dpl-dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:4px;vertical-align:-1px;}
.dpl-steps{margin-top:6px;color:var(--dsw-alias-label-secondary,#9aa6c2);font-size:11px;}
@media (max-width:720px){.dpl-pending{top:auto;bottom:56px;}.dpl-legend{display:none;}}
`;

    const kb = (n) => (n >= 1024 * 1024 ? `${(n / 1048576).toFixed(2)} MB` : `${Math.round(n / 1024)} KB`);

    function Row({ n, name, status, value }) {
      return h("div", { className: "dpl-row" },
        h("span", { className: `dpl-mark ${status}`, title: status }, MARK[status]),
        h("div", null, h("span", { className: "dpl-name" }, `${n} ${name}`), h("div", { className: "dpl-val" }, value)));
    }

    function Hud({ model }) {
      useProbe();
      const [, setTick] = useState(0);
      useEffect(() => {
        const t = setInterval(() => setTick((x) => x + 1), 500);
        return () => clearInterval(t);
      }, []);
      const st = engine ? engine.stats() : null;
      const s = model.stats;
      const c = probe.chunk;
      const at = probe.autotest;
      const v = at?.verdict;
      const lastApproval = probe.approvals[probe.approvals.length - 1];

      const chunkStatus = c.state === "ready" ? (c.matchesClient ? "ok" : "warn") : c.state === "error" ? "bad" : "wait";
      const chunkVal = c.state === "ready"
        ? `${c.loadMs} ms · ${c.resource?.fromCache ? "来自缓存 · " : c.resource?.transferSize ? `${kb(c.resource.transferSize)} · ` : ""}rev ${c.resource?.url?.match(/rev=([^&]+)/)?.[1] ?? "?"} · build ${c.buildId}${c.matchesClient ? "" : `（主文件是 ${CLIENT_BUILD}，分块是旧的）`}`
        : c.state === "error" ? c.error : "加载中…";
      const persistStatus = !st ? "wait" : (st.created !== 1 || st.isContextLost || st.lost) ? "bad" : (v?.rendererPersists ? "ok" : st.attaches > 1 ? "ok" : "wait");
      const persistVal = st ? `渲染器创建 ${st.created} 次 · 挂上 ${st.attaches} 次 · 摘下 ${st.detaches} 次 · 丢上下文 ${st.lost}` : "—";
      const frameStatus = !st ? "wait" : st.framesDetached ? "bad" : v ? (v.stopsWhenAway && v.resumes ? "ok" : "bad") : "wait";
      const bench = at?.steps?.find((x) => x.name === "bench");
      const bench10 = at?.steps?.find((x) => x.name === "bench-x10");
      const frameVal = st
        ? `${st.cpuMs} ms/帧（p95 ${st.cpuP95}）· ${st.fps} fps · ${st.calls} 次绘制 · ${st.size.join("×")}@${st.pixelRatio}x`
          + (bench ? ` · 同步 ${bench.avgMs} ms，×10 人 ${bench10?.avgMs ?? "?"} ms` : "")
          + (v ? ` · 切走后 ${v.stopsWhenAway ? "不再渲染" : "仍在渲染"}` : " · 点「自检」测切换")
        : "—";
      const pulseStatus = s.people === 0 ? "wait" : s.proj.running === 0 ? (s.proj.withPulse ? "ok" : "wait") : s.proj.runningWithPulse === s.proj.running ? "ok" : "warn";
      const pulseVal = `${s.proj.withPulse}/${s.people} 有投影 · 运行中 ${s.proj.runningWithPulse}/${s.proj.running} · 正在用工具 ${s.proj.withLiveTool} · 上次出错 ${s.proj.lastError}`
        + (probe.refresh ? (probe.refresh.running ? ` · 刷新 ${probe.refresh.requested} 个中…` : probe.refresh.error ? ` · ${probe.refresh.error}` : ` · 刷新 ${probe.refresh.requested} 个用 ${probe.refresh.totalMs} ms，${probe.refresh.withPulseBefore}→${probe.refresh.withPulseAfter}`) : "");
      const sessStatus = s.people ? "ok" : "wait";
      const sessVal = `${s.people} 人（主对话 ${s.topLevel}，子代理 ${s.subagentsShown}/${s.subagentsTotal}）· ${s.workspaces} 座岛（WSL ${s.wslWorkspaces}）· WSL 会话 ${s.wslByWorkspace} · 路径对不上 ${s.wslMismatch} · 未归组 ${s.unassigned}`;
      const apprStatus = !lastApproval ? "wait" : lastApproval.result !== "ok" ? "bad" : lastApproval.decision !== "allowed-once" ? "ok" : lastApproval.resumedMs !== null ? "ok" : "warn";
      const apprVal = !lastApproval
        ? `${model.pending.length} 个在等你 · 有审批时在右上角点「允许一次」`
        : `${lastApproval.decision === "allowed-once" ? "允许一次" : "拒绝"} → ${lastApproval.result}${lastApproval.settledMs !== null ? `（${lastApproval.settledMs} ms）` : ""}`
          + (lastApproval.decision === "allowed-once" ? (lastApproval.resumedMs !== null ? ` · 对话 ${(lastApproval.resumedMs / 1000).toFixed(1)} s 后继续运行` : " · 等对话继续…") : "");

      return h("div", { className: "dpl-card dpl-hud" },
        h("div", { className: "dpl-h" }, h("b", null, "星球 · M0 探针"), h("span", { className: "dpl-sub" }, `build ${CLIENT_BUILD}`)),
        h(Row, { n: "①", name: "three.js 分块", status: chunkStatus, value: chunkVal }),
        h(Row, { n: "②", name: "渲染器常驻", status: persistStatus, value: persistVal }),
        h(Row, { n: "③", name: "帧时间", status: frameStatus, value: frameVal }),
        h(Row, { n: "④", name: "agentPulse 投影", status: pulseStatus, value: pulseVal }),
        h(Row, { n: "⑤", name: "会话和子代理", status: sessStatus, value: sessVal }),
        h(Row, { n: "⑥", name: "在星球上审批", status: apprStatus, value: apprVal }),
        h("div", { className: "dpl-btns" },
          h("button", { className: "dpl-btn primary", disabled: Boolean(at?.running), onClick: () => autotest() }, at?.running ? "自检中…" : "自检（切走再切回）"),
          h("button", { className: "dpl-btn", disabled: Boolean(probe.refresh?.running), onClick: () => refreshCold(20) }, "刷新 20 个冷会话的投影"),
          h("button", { className: "dpl-btn", onClick: () => { const k = (st?.stress ?? 1) === 1 ? 10 : 1; engine?.setStress(k); bump(); } }, (st?.stress ?? 1) === 1 ? "人数 ×10" : "人数 ×1")),
        at && !at.running ? h("div", { className: "dpl-steps" },
          at.error ? `自检出错：${at.error}` : `自检 ${Object.entries(at.verdict ?? {}).map(([k, ok]) => `${k} ${ok ? "✓" : "✕"}`).join(" · ")}`) : null,
        at?.running ? h("div", { className: "dpl-steps" }, `自检中：${at.steps.map((x) => x.name).join(" → ") || "打开星球"}`) : null,
        probe.errors.length ? h("div", { className: "dpl-steps", style: { color: "#ff8d8d" } }, `错误：${probe.errors[probe.errors.length - 1].where} · ${probe.errors[probe.errors.length - 1].message}`) : null);
    }

    function Pending({ model }) {
      useProbe();
      if (!model.pending.length) return null;
      return h("div", { className: "dpl-card dpl-pending" },
        h("div", { className: "dpl-h" }, h("b", null, `在等你（${model.pending.length}）`)),
        model.pending.slice(0, 6).map((it) => h("div", { key: it.id + it.kind, className: "dpl-item" },
          h("div", { className: "dpl-title", title: it.title }, it.title),
          h("div", { className: "dpl-sub" }, KIND_LABEL[it.kind] ?? it.kind),
          h("div", { className: "dpl-btns", style: { marginTop: 4 } },
            it.kind === "approval" ? [
              h("button", { key: "a", className: "dpl-btn primary", onClick: () => answer(it, "allowed-once") }, "允许一次"),
              h("button", { key: "r", className: "dpl-btn danger", onClick: () => answer(it, "rejected") }, "拒绝"),
            ] : null,
            h("button", { className: "dpl-btn", onClick: () => services?.uiWorkspace?.openSession(it.id) }, "打开对话")))));
    }

    function Selected({ model }) {
      useProbe();
      const p = selectedId ? model.people.find((x) => x.id === selectedId) : null;
      if (!p) return null;
      return h("div", { className: "dpl-card dpl-sel" },
        h("div", { className: "dpl-h" },
          h("span", { className: "dpl-title", title: p.title }, p.title),
          h("button", { className: "dpl-btn", style: { padding: "0 8px" }, onClick: () => { selectedId = null; bump(); } }, "×")),
        h("div", null, h("span", { className: "dpl-dot", style: { background: STATE_HEX[p.state] } }), STATE_LABEL[p.state],
          p.tool ? ` · ${p.tool}${p.target ? ` ${p.target}` : ""}` : "", p.sub ? " · 子代理" : ""),
        h("div", { className: "dpl-sub" }, `${model.islandTitle.get(p.island ?? "__raft") ?? "未归组"}${p.cwd ? ` · ${p.cwd}` : ""}`),
        h("div", { className: "dpl-btns" }, h("button", { className: "dpl-btn primary", onClick: () => services?.uiWorkspace?.openSession(p.id) }, "打开对话")));
    }

    function Legend() {
      return h("div", { className: "dpl-card dpl-legend" },
        Object.keys(STATE_LABEL).map((k) => h("span", { key: k }, h("span", { className: "dpl-dot", style: { background: STATE_HEX[k] } }), STATE_LABEL[k])));
    }

    function PlanetPage(props) {
      const { useWorkspaces, useSessions, useSessionStatus } = props;
      const hostRef = useRef(null);
      const ws = useWorkspaces ? useWorkspaces((s) => s) : null;
      const ss = useSessions ? useSessions((s) => s) : null;
      const status = useSessionStatus ? useSessionStatus((m) => m) : null;
      const model = useMemo(() => buildModel(ws, ss, status), [ws, ss, status]);
      useProbe();

      useEffect(() => {
        current = model;
        probe.data = model.stats;
        probe.pending = model.pending.map((p) => ({ id: p.id, kind: p.kind, shown: p.shown }));
        observeApprovals(model);
        dirty = true;
        if (engine) engine.setData(model.scene);
      }, [model]);

      useEffect(() => {
        let alive = true;
        probe.mounts++;
        probe.panelMounted = true;
        log("mount");
        loadEngine().then((e) => {
          if (!alive || !hostRef.current) return;
          e.attach(hostRef.current);
          if (current) e.setData(current.scene);
          bump();
        }).catch(() => {});
        return () => {
          alive = false;
          probe.unmounts++;
          probe.panelMounted = false;
          engine?.detach();
          log("unmount");
        };
      }, []);

      return h("div", { className: "dpl-root" },
        h("style", null, CSS),
        h("div", { ref: hostRef, className: "dpl-stage" }),
        probe.chunk.state !== "ready" ? h("div", { className: "dpl-boot" }, probe.chunk.state === "error" ? `three.js 分块加载失败：${probe.chunk.error}` : "正在加载星球…") : null,
        h(Hud, { model }),
        h(Pending, { model }),
        h(Selected, { model }),
        h(Legend));
    }

    function PlanetIcon({ size }) {
      const px = typeof size === "number" ? size : 16;
      return h("svg", { width: px, height: px, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", "aria-hidden": true },
        h("circle", { cx: 12, cy: 12, r: 6.5 }),
        h("path", { d: "M3.2 15.6c-1.4 1.6-1.6 2.9-.6 3.4 1.9 1 8.2-1.5 13.9-5.6 5-3.6 7.9-7.4 6.4-8.4-.8-.5-2.3-.1-4.1.9" }),
        h("path", { d: "M9.2 9.6c.9-.4 1.9-.2 2.5.5M14.5 14.2l.01 0" }));
    }

    return {
      inject: ["slots", "layout", "uiWorkspace", "sessions"],
      apply(ctx) {
        services = { layout: ctx.layout, uiWorkspace: ctx.uiWorkspace, sessions: ctx.sessions };
        ctx.slots.inject("main", () => ctx.slots.register({ name: "main", key: PANEL_ID }, PlanetPage));
        ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
          name: "sidebar.panellist", id: PANEL_ID, order: 30, label: () => "星球",
        }, PlanetIcon));

        ctx.effect(() => () => {
          engine?.dispose();
          engine = null;
          enginePromise = null;
        }, "dsh-planet: engine");

        ctx.effect(() => {
          const t = setInterval(() => { report(false); }, 3000);
          report(true);
          return () => clearInterval(t);
        }, "dsh-planet: probe report");

        ctx.effect(() => {
          let handled = null;
          let stopped = false;
          const tick = async () => {
            try {
              const res = await fetch("/api/dsh-planet/probe/command", { credentials: "same-origin", cache: "no-store" });
              if (!res.ok || stopped) return;
              const cmd = await res.json();
              if (!cmd?.nonce || cmd.nonce === handled) return;
              handled = cmd.nonce;
              if (typeof cmd.at === "number" && cmd.at < probe.loadedAt) return; // written before this page booted
              runCommand(cmd);
            } catch { /* no host route: ignore */ }
          };
          const t = setInterval(tick, 3000);
          tick();
          return () => { stopped = true; clearInterval(t); };
        }, "dsh-planet: probe commands");
      },
    };
  },
});

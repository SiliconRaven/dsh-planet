// Measuring one view of the planet in a page reached over CDP (the dev harness or DSH itself).
//   const env = { page, browser, shotsDir, log };
//   const r = await scenario(env, "busy/island", VIEWS.island, { warmMs: 2500, ms: 6000 });
// r: real frame times (requestAnimationFrame), the engine's own numbers (stats(): CPU and GPU ms per
// frame, quality level, draw calls), main-thread busy time and heap (Performance.getMetrics), CPU of
// the renderer and GPU processes (SystemInfo.getProcessInfo), long tasks, a synchronous bench and a
// screenshot. Before measuring, a view waits until frames flow again (settle): the first close-up in a
// fresh browser can block for many seconds while the GPU process compiles shaders, and that wait is
// recorded on its own (settle.worstGap) instead of spoiling the window.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { sleep } from "./cdp.mjs";

/**
 * Installed once per document: records frame gaps and long tasks between start() and stop(). Versioned:
 * a page that outlives a run (DSH stays open) gets the current one, and an older one stops its loop.
 */
const PROBE_VERSION = 2;
const PROBE = `(() => {
  if (window.__perfProbe?.v === ${PROBE_VERSION}) return true;
  if (window.__perfProbe) window.__perfProbe.dead = true;
  const P = window.__perfProbe = { v: ${PROBE_VERSION}, frames: [], long: [], on: false, t0: 0, settleLong: null, dead: false };
  let last = 0;
  const loop = (t) => { if (P.dead) return; if (P.on) { if (last) P.frames.push(Math.round((t - last) * 100) / 100); last = t; } else last = 0; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  try { new PerformanceObserver((l) => { if (P.on) for (const e of l.getEntries()) P.long.push(Math.round(e.duration)); }).observe({ type: "longtask" }); } catch {}
  try { new PerformanceObserver((l) => { if (P.settleLong) for (const e of l.getEntries()) P.settleLong.push(Math.round(e.duration)); }).observe({ type: "longtask" }); } catch {}
  // resolves once frames have come at least every 100 ms for a second (and minMs has passed), or at maxMs
  P.settle = (minMs, maxMs) => new Promise((res) => {
    const t0 = performance.now(), longs = P.settleLong = [];
    let prev = 0, lastBad = t0, worst = 0, done = false;
    const finish = (timeout) => { if (done) return; done = true; P.settleLong = null; res({ ms: Math.round(performance.now() - t0), worstGap: Math.round(worst), longest: longs.length ? Math.max(...longs) : 0, longTotal: longs.reduce((a, b) => a + b, 0), timeout }); };
    const tick = (t) => {
      if (done) return;
      if (prev) { const g = t - prev; if (g > worst) worst = g; if (g > 100) lastBad = t; }
      prev = t;
      if (t - lastBad >= 1000 && t - t0 >= minMs) return finish(false);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    setTimeout(() => finish(true), maxMs);
  });
  P.start = () => { P.frames = []; P.long = []; last = 0; P.on = true; P.t0 = performance.now(); return true; };
  P.stop = () => { P.on = false; return { ms: performance.now() - P.t0, frames: P.frames, long: P.long }; };
  return true;
})()`;

const SAMPLE = `(() => {
  const s = window.__dshPlanet?.stats?.();
  if (!s) return { none: true, vis: document.visibilityState };
  return { vis: document.visibilityState, running: s.running, fps: s.fps, cpuMs: s.cpuMs, cpuP50: s.cpuP50 ?? null, cpuP95: s.cpuP95, intervalMs: s.intervalMs,
    gpuMs: s.quality?.gpuMs ?? null, q: s.quality?.level, qName: s.quality?.name, qAuto: s.quality?.auto, calls: s.calls, triangles: s.triangles,
    people: s.people, islands: s.islands, lod: s.lod, dpr: s.pixelRatio, size: s.size, power: s.power?.mode, pending: s.build?.pending };
})()`;

/**
 * Views: in-page code that points the camera. Each may leave window.__perfTeardown for the next view.
 * (the biggest island: most residents, then most houses; a person: someone working, else anyone grown-up)
 */
export const VIEWS = {
  overview: `__dshPlanet.setHour(12); __dshPlanet.overview(); true`,
  island: `(() => { __dshPlanet.setHour(12); const w = __dshPlanet.world; const isl = [...(w?.islands ?? [])].sort((a, b) => (b.residents?.length ?? b.residents ?? 0) - (a.residents?.length ?? a.residents ?? 0) || (b.houses?.length ?? b.houses ?? 0) - (a.houses?.length ?? a.houses ?? 0))[0];
    if (!isl) return false; __dshPlanet.focus(isl.id); return true; })()`,
  person: `(() => { __dshPlanet.setHour(12); const ps = (__dshPlanet.world?.people ?? []).filter((p) => !p.sub);
    const p = ps.find((x) => x.state === "working") ?? ps.find((x) => x.state !== "idle") ?? ps[0]; if (!p) return false; __dshPlanet.focus(p.id); return true; })()`,
  night: `__dshPlanet.setHour(22); __dshPlanet.overview(); true`,
  // the camera keeps moving: a turn to the next island every 1.2 s
  tour: `(() => { __dshPlanet.setHour(12); __dshPlanet.overview(); const ids = (__dshPlanet.world?.islands ?? []).map((i) => i.id); if (!ids.length) return false;
    let k = 0; const t = setInterval(() => { __dshPlanet.turnTo(ids[k++ % ids.length], { ms: 1000 }); }, 1200);
    window.__perfTeardown = () => { clearInterval(t); __dshPlanet.overview(); }; return true; })()`,
};

const TEARDOWN = `(() => { const f = window.__perfTeardown; window.__perfTeardown = null; if (f) f(); return true; })()`;

const r2 = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null);
const median = (xs) => {
  const a = xs.filter(Number.isFinite).sort((x, y) => x - y);
  return a.length ? a[Math.floor(a.length / 2)] : null;
};
const pct = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : null);

function frameSummary(frames, ms) {
  const a = frames.slice().sort((x, y) => x - y);
  const sum = frames.reduce((s, x) => s + x, 0);
  return {
    n: frames.length,
    fps: sum > 0 ? Math.round((frames.length / sum) * 1000 * 10) / 10 : 0,
    p50: r2(pct(a, 0.5)), p95: r2(pct(a, 0.95)), p99: r2(pct(a, 0.99)), max: r2(a.at(-1) ?? null),
    // below 40 fps / a visible hitch
    over25: frames.length ? r2((frames.filter((x) => x > 25).length / frames.length) * 100) : null,
    over50: frames.filter((x) => x > 50).length,
    // a window that drew next to nothing: hidden, covered or stalled
    stalled: frames.length < (ms / 1000) * 5,
  };
}

const metricMap = (m) => Object.fromEntries((m?.metrics ?? []).map((x) => [x.name, x.value]));

async function processCpu(browser) {
  if (!browser) return null;
  try {
    const { processInfo } = await browser.send("SystemInfo.getProcessInfo", {}, 10_000);
    const by = {};
    for (const p of processInfo) by[p.type] = (by[p.type] ?? 0) + p.cpuTime;
    return by;
  } catch {
    return null;
  }
}

/** Point the camera (a VIEWS entry), wait, measure, bench, screenshot. Never throws: errors go in .error. */
export async function scenario(env, name, view, { warmMs = 2500, ms = 6000, bench = true, shot = true } = {}) {
  const { page, browser, log } = env;
  const out = { name, at: new Date().toISOString() };
  try {
    await page.eval(TEARDOWN);
    await page.eval(PROBE);
    if (env.beforeEach) await env.beforeEach();
    const ok = view ? await page.eval(view) : true;
    if (ok === false) { out.skipped = "nothing to look at here"; log?.(`  ${name}: skipped (${out.skipped})`); return out; }
    out.settle = await page.eval(`__perfProbe.settle(${warmMs}, 90000)`, 100_000);
    const m0 = metricMap(await page.send("Performance.getMetrics"));
    const c0 = await processCpu(browser);
    const t0 = Date.now();
    await page.eval(`__perfProbe.start()`);
    const samples = [];
    while (Date.now() - t0 < ms) {
      await sleep(Math.min(1000, Math.max(50, ms - (Date.now() - t0))));
      samples.push(await page.eval(SAMPLE));
    }
    const raw = await page.eval(`__perfProbe.stop()`);
    const wall = (Date.now() - t0) / 1000;
    const m1 = metricMap(await page.send("Performance.getMetrics"));
    const c1 = await processCpu(browser);
    const s = samples.filter((x) => x && !x.none);
    const last = s.at(-1) ?? {};
    const dt = (m1.Timestamp ?? 0) - (m0.Timestamp ?? 0) || wall;
    const d = (k) => ((m1[k] ?? 0) - (m0[k] ?? 0)) / dt * 100;
    out.frames = frameSummary(raw.frames, raw.ms);
    out.engine = {
      // (cpuMs: the median frame; the engine's own average over its last 240 frames keeps one stall for seconds)
      fps: median(s.map((x) => x.fps)), cpuMs: median(s.map((x) => x.cpuP50 ?? x.cpuMs)), cpuAvg: median(s.map((x) => x.cpuMs)), cpuP95: s.length ? Math.max(...s.map((x) => x.cpuP95 ?? 0)) : null,
      gpuMs: median(s.map((x) => x.gpuMs)), quality: last.qName ?? null, qualityLevel: last.q ?? null, qualityAuto: last.qAuto ?? null,
      calls: median(s.map((x) => x.calls)), triangles: median(s.map((x) => x.triangles)), people: last.people ?? null, islands: last.islands ?? null,
      lod: last.lod ?? null, dpr: last.dpr ?? null, size: last.size ?? null, power: last.power ?? null, pendingBuilds: last.pending ?? null,
    };
    out.visibility = { samples: samples.length, hidden: samples.filter((x) => x?.vis !== "visible").length, notRunning: s.filter((x) => x.running === false).length };
    out.hidden = out.visibility.hidden * 2 >= samples.length || out.visibility.notRunning * 2 >= samples.length;
    out.main = {
      busyPct: r2(d("TaskDuration")), scriptPct: r2(d("ScriptDuration")), layoutPct: r2(d("LayoutDuration") + d("RecalcStyleDuration")),
      heapMB: r2((m1.JSHeapUsedSize ?? 0) / 1048576), nodes: m1.Nodes ?? null,
    };
    if (c0 && c1) {
      out.cpu = Object.fromEntries(Object.keys(c1).filter((k) => /^(renderer|GPU|browser)$/.test(k)).map((k) => [k, r2(((c1[k] - (c0[k] ?? 0)) / wall) * 100)]));
    }
    out.longTasks = { n: raw.long.length, totalMs: raw.long.reduce((a, b) => a + b, 0), max: raw.long.length ? Math.max(...raw.long) : 0 };
    if (bench) {
      try {
        const b = await page.eval(`(() => { const b = __dshPlanet.bench(60); return b ? { avgMs: b.avgMs, calls: b.callsWithShadowsAndPost, triangles: b.trianglesAll, quality: b.quality, size: b.size, pixelRatio: b.pixelRatio } : null; })()`, 120_000);
        out.bench = b;
      } catch (err) { out.bench = { error: String(err.message ?? err) }; }
    }
    if (shot && env.shotsDir) {
      try {
        const { data } = await page.send("Page.captureScreenshot", { format: "jpeg", quality: 70 });
        const file = `${name.replace(/[^a-z0-9._-]+/gi, "_")}.jpg`;
        await writeFile(join(env.shotsDir, file), Buffer.from(data, "base64"));
        out.shot = `shots/${file}`;
      } catch { /* a screenshot is a nice-to-have */ }
    }
    const f = out.frames, e = out.engine;
    const st = out.settle?.worstGap >= 500 ? `  [进入时卡 ${(out.settle.worstGap / 1000).toFixed(1)} s]` : "";
    const cap = out.bench?.avgMs > 0 ? Math.round(1000 / out.bench.avgMs) : null;
    log?.(`  ${name}: 画了 ${e.fps ?? "-"} 帧/秒，能跑到 ${cap ?? "-"}（同步渲染 ${out.bench?.avgMs ?? "-"} ms，GPU ${e.gpuMs ?? "-"} ms，${e.quality}）  页面 p95 ${f.p95} ms，慢帧 ${f.over25}%${st}${out.hidden ? "  [窗口不可见：不算数]" : ""}`);
  } catch (err) {
    out.error = String(err?.message ?? err);
    log?.(`  ${name}: ERROR ${out.error}`);
  } finally {
    try { await page.eval(TEARDOWN); } catch { /* page gone */ }
  }
  return out;
}

/** Wait until the planet has drawn its islands and finished building them; { ms, stats } or { timeout }. */
export async function waitPlanet(page, { timeoutMs = 90_000 } = {}) {
  const t0 = Date.now();
  let last = null, steady = 0;
  while (Date.now() - t0 < timeoutMs) {
    let now = null;
    try {
      now = await page.eval(`(() => { const p = window.__dshPlanet; const s = p?.stats?.(); if (!s) return null;
        return { running: s.running, islands: s.islands, pending: s.build?.pending ?? 0, world: p.world?.islands?.length ?? null, people: s.people, firstToDoneMs: s.build?.firstToDoneMs ?? null }; })()`);
    } catch { now = null; }
    // (islands on another planet are in the world but not drawn: wait for the drawn count to settle)
    const done = now && now.world != null && now.pending === 0 && (now.islands > 0 || now.world === 0);
    steady = done && last && last.islands === now.islands ? steady + 1 : 0;
    last = now;
    if (steady >= 3) return { ms: Date.now() - t0, ...last };
    await sleep(300);
  }
  return { timeout: true, ms: Date.now() - t0, ...(last ?? {}) };
}

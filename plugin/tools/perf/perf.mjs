#!/usr/bin/env node
// dsh-planet performance run: one command, no clicks, no packages (Node 22+). See docs/perf-test.md.
//
//   node tools/perf/perf.mjs              both parts:
//     1. 实验台 lab: the dev harness (mock data, the same every time) in Edge or Chrome, several data sizes
//        and camera views, then each quality level forced in turn;
//     2. 真实 DSH: starts DSH with a DevTools port, opens the planet, measures it idle, then starts a few
//        conversations in a test project (~/dsh-planet-perf), sends each a long tool-free task and
//        measures while they work (planet, their island, a conversation window), then archives them.
//   --lab-only | --dsh-only      one part
//   --quick                      shorter windows, fewer cases (~3 min)
//   --agents N                   conversations to start in DSH (default 3; 0: send no messages)
//   --lines N                    lines each one is asked to write (default 300; a plain copying task, so a thinking
//                                model has nothing to think about)
//   --task idioms                the first, harder task (a four-character idiom per number): a thinking model may think
//                                for a long time, to see whether the page freezes meanwhile
//   --agent-wait S               after the measurements, wait at most S seconds for them to finish (default 90), then
//                                stop and archive them
//   --restart-dsh                DSH is running without the DevTools port: close it (force) and start it again
//   --install                    first build this checkout (--release) and link it into DSH (tools/dev-install.mjs):
//                                for a machine whose DSH has no dsh-planet yet, or an older one
//   --no-shots                   no screenshots (DSH's show your project names)
//   --browser <exe> --dsh <exe>  where Edge/Chrome and DSH are, when not in the usual place
//   --out <dir>                  where the results go (default perf-results/<machine>-<time>/)
//   node tools/perf/perf.mjs compare <a.json> <b.json>   two runs side by side (markdown)
//
// Results: report.md (read this), report.json (everything), shots/*.jpg, log.txt, and <dir>.zip. The report is
// saved after every step and on Ctrl+C, so a run stopped halfway keeps what it measured. When the DSH page stops
// answering for more than 2 s while the agents work, dsh-agents.cpuprofile holds what its main thread was doing
// (open it in DevTools → Performance).
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, readdirSync, appendFileSync, writeFileSync } from "node:fs";
import { homedir, hostname, tmpdir, cpus, totalmem, release, platform } from "node:os";
import { join, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { connect, connectPage, targets, version, sleep } from "./cdp.mjs";
import { serve } from "./serve.mjs";
import { scenario, VIEWS, waitPlanet } from "./measure.mjs";
import { toMarkdown, compareMarkdown } from "./report.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const argv = process.argv.slice(2);
const flag = (k) => argv.includes(`--${k}`);
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : d; };

if (argv[0] === "compare") {
  const [a, b] = [argv[1], argv[2]].map((p) => JSON.parse(readFileSync(resolve(p), "utf8")));
  process.stdout.write(compareMarkdown(a, b));
  process.exit(0);
}

if (Number(process.versions.node.split(".")[0]) < 22) {
  console.error(`需要 Node 22 或更新（现在是 ${process.version}）`);
  process.exit(1);
}

const QUICK = flag("quick");
const WARM = QUICK ? 1500 : 2500;
const MS = QUICK ? 3500 : 6000;
const AGENTS = Math.max(0, Math.min(8, Number(opt("agents", "3")) || 0));
const LINES = Math.max(20, Number(opt("lines", "300")) || 300);
const AGENT_WAIT = Math.max(0, Number(opt("agent-wait", "90")) || 0) * 1000;
const SHOTS = !flag("no-shots");
const LAB_PORT = 9335, DSH_PORT = 9334;
const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 13);
const OUT = resolve(opt("out", join(ROOT, "perf-results", `${hostname().replace(/[^a-z0-9-]+/gi, "_")}-${stamp}`)));
mkdirSync(join(OUT, "shots"), { recursive: true });
const LOG = join(OUT, "log.txt");
/** a path for the report: the home folder as ~ */
const tidy = (p) => String(p).replace(homedir(), "~");
const log = (msg) => { console.log(msg); appendFileSync(LOG, msg + "\n"); };

const report = {
  tool: "dsh-planet perf 1", at: new Date().toISOString(), args: argv, quick: QUICK, partial: true,
  machine: machineInfo(), lab: null, dsh: null, notes: [],
};

/** Everything measured so far to report.json and report.md: after every step, and on Ctrl+C. */
function save() {
  try {
    writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));
    writeFileSync(join(OUT, "report.md"), toMarkdown(report));
  } catch { /* the next save tries again */ }
}
process.on("SIGINT", () => {
  report.notes.push("中途按了 Ctrl+C：这是停下之前测到的。DSH 里的测试对话可能还没归档，星球的省电模式可能还是「流畅」。");
  save();
  log(`\n中断：已经测到的存进了 ${join(OUT, "report.md")}`);
  process.exit(130);
});


// ---------------------------------------------------------------- machine

function machineInfo() {
  const info = { os: `${platform()} ${release()}`, cpu: cpus()[0]?.model?.trim() ?? "?", threads: cpus().length, memoryGB: Math.round(totalmem() / 1073741824), gpus: [], onBattery: null, powerPlan: null, node: process.version };
  if (platform() !== "win32") return info;
  try {
    const ps = `[Console]::OutputEncoding = [Text.Encoding]::UTF8
$v = @(Get-CimInstance Win32_VideoController | ForEach-Object { [pscustomobject]@{ name = $_.Name; driver = $_.DriverVersion; driverDate = "$($_.DriverDate)"; w = $_.CurrentHorizontalResolution; h = $_.CurrentVerticalResolution; hz = $_.CurrentRefreshRate } })
$b = @(Get-CimInstance Win32_Battery | ForEach-Object { [pscustomobject]@{ status = $_.BatteryStatus; charge = $_.EstimatedChargeRemaining } })
$p = (powercfg /getactivescheme 2>$null) -join ' '
$o = Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Power\\User\\PowerSchemes' -ErrorAction SilentlyContinue
[pscustomobject]@{ gpus = $v; battery = $b; plan = $p; ac = "$($o.ActiveOverlayAcPowerScheme)"; dc = "$($o.ActiveOverlayDcPowerScheme)" } | ConvertTo-Json -Depth 4 -Compress`;
    const j = JSON.parse(execFileSync("powershell", ["-NoProfile", "-Command", ps], { encoding: "utf8", timeout: 30_000, stdio: ["ignore", "pipe", "ignore"] }));
    info.gpus = (j.gpus ?? []).filter((g) => g?.name);
    const bat = (j.battery ?? [])[0];
    // (BatteryStatus 2: on mains; 1: discharging)
    info.onBattery = bat ? bat.status !== 2 && bat.status !== 6 && bat.status !== 7 && bat.status !== 8 && bat.status !== 9 : false;
    info.battery = bat ?? null;
    info.powerPlan = (j.plan ?? "").replace(/^.*?:\s*[0-9a-f-]{36}\s*/i, "").trim() || null;
    // Windows 11's 电源模式 slider (Settings → System → Power): what a laptop's iGPU gets depends on it
    const MODES = { "ded574b5-45a0-4f42-8737-46345c09c238": "最佳性能", "00000000-0000-0000-0000-000000000000": "平衡", "961cc777-2547-4f9d-8174-7d86181b8a7a": "最佳能效", "3af9b8d9-7c97-431d-ad78-34a8bfea439f": "更好的性能" };
    const mode = (g) => (g ? MODES[g.toLowerCase()] ?? g : null);
    info.powerMode = { ac: mode(j.ac), dc: mode(j.dc) };
  } catch (err) {
    info.error = String(err.message ?? err).slice(0, 200);
  }
  return info;
}

async function gpuInfo(browser) {
  try {
    const { gpu } = await browser.send("SystemInfo.getInfo", {}, 15_000);
    return {
      devices: gpu.devices.map((d) => ({ name: d.deviceString, vendor: d.vendorId, driver: d.driverVersion })),
      features: gpu.featureStatus,
      angle: gpu.auxAttributes?.glRenderer ?? null,
      // (Chrome's ANGLE backend and whether the GPU is the low-power one)
      aux: Object.fromEntries(Object.entries(gpu.auxAttributes ?? {}).filter(([k]) => /^(glRenderer|glVendor|glVersion|displayType|optimus|amdSwitchable|isAsan|inProcessGpu|passthroughCmdDecoder|sandboxed|skiaBackendType|hardwareOverlaysSupported|directComposition|supportsOverlays)$/.test(k))),
    };
  } catch (err) {
    return { error: String(err.message ?? err) };
  }
}

// ---------------------------------------------------------------- 1. lab: dev harness in Edge / Chrome

function findBrowser() {
  const given = opt("browser");
  if (given) return given;
  const pf = process.env["ProgramFiles"] ?? "C:\\Program Files", pf86 = process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)", la = process.env.LOCALAPPDATA ?? "";
  return [
    join(pf86, "Microsoft\\Edge\\Application\\msedge.exe"), join(pf, "Microsoft\\Edge\\Application\\msedge.exe"),
    join(pf, "Google\\Chrome\\Application\\chrome.exe"), join(pf86, "Google\\Chrome\\Application\\chrome.exe"), join(la, "Google\\Chrome\\Application\\chrome.exe"),
  ].find((p) => existsSync(p)) ?? null;
}

const newest = (dir) => {
  let t = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    t = Math.max(t, e.isDirectory() ? newest(p) : statSync(p).mtimeMs);
  }
  return t;
};

/** dist/ (what the harness loads) must exist and be newer than src/; build it when not. */
function ensureBuild() {
  const files = ["dist/client.js", "dist/client.three.js"].map((f) => join(ROOT, f));
  const stale = files.some((f) => !existsSync(f)) || Math.min(...files.map((f) => statSync(f).mtimeMs)) < newest(join(ROOT, "src"));
  if (!stale) return;
  if (!existsSync(join(ROOT, "node_modules", "esbuild")) || !existsSync(join(ROOT, "node_modules", "three"))) {
    log("装依赖（npm install，第一次要联网）…");
    execFileSync(process.platform === "win32" ? "npm.cmd" : "npm", ["install", "--no-audit", "--no-fund"], { cwd: ROOT, stdio: "inherit", shell: process.platform === "win32" });
  }
  log("构建 dist/ …");
  execFileSync(process.execPath, ["tools/build.mjs"], { cwd: ROOT, stdio: "inherit" });
}

async function runLab() {
  log("\n== 1. 实验台（开发测试页，模拟数据） ==");
  const exe = findBrowser();
  if (!exe) { log("没找到 Edge 或 Chrome（用 --browser 指定）：跳过实验台"); return { skipped: "no browser" }; }
  ensureBuild();
  const server = await serve(ROOT);
  const profile = mkdtempSync(join(tmpdir(), "dsh-planet-perf-"));
  const base = `http://127.0.0.1:${server.port}/dev/harness.html`;
  const proc = spawn(exe, [
    `--remote-debugging-port=${LAB_PORT}`, `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--disable-extensions",
    "--disable-sync", "--window-position=40,40", "--window-size=1280,840",
    // (keep drawing at full rate when another window covers part of it)
    "--disable-features=CalculateNativeWinOcclusion", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
    `--app=${base}?preset=empty`,
  ], { stdio: "ignore", detached: false });
  // (powerSmooth: the planet is set to 流畅 in every page; otherwise a window that is not in front draws 30 fps at most)
  const lab = { browser: null, gpu: null, presets: [], sweep: [], errors: [], powerSmooth: true };
  report.lab = lab;
  let page = null, browser = null;
  const smooth = () => page.eval(`window.__dshPlanet?.auto?.power?.("smooth"); true`).catch(() => false);
  try {
    page = await connectPage(LAB_PORT, (t) => t.url.startsWith(base), { timeoutMs: 30_000 });
    const v = await version(LAB_PORT);
    lab.browser = v?.Browser ?? null;
    browser = await connect(v.webSocketDebuggerUrl);
    lab.gpu = await gpuInfo(browser);
    log(`浏览器 ${lab.browser} · ${lab.gpu.angle ?? lab.gpu.devices?.[0]?.name ?? "?"}`);
    await page.send("Page.enable");
    await page.send("Performance.enable");
    await page.send("Runtime.enable");
    page.on("Runtime.exceptionThrown", (e) => { if (lab.errors.length < 30) lab.errors.push(String(e.exceptionDetails?.exception?.description ?? e.exceptionDetails?.text).split("\n")[0].slice(0, 300)); });
    const env = { page, browser, log, shotsDir: SHOTS ? join(OUT, "shots") : null };

    // (every page starts from the top quality, as on a first start: the engine remembers the level a GPU
    // settled on, and these pages share one origin)
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `try { localStorage.removeItem("dsh-planet:quality:v1"); } catch {}` });
    const presets = QUICK ? ["real", "busy"] : ["real", "busy", "huge", "mass"];
    const views = QUICK ? ["overview", "island", "tour"] : ["overview", "island", "person", "night", "tour"];
    for (const preset of presets) {
      const t0 = Date.now();
      await page.send("Page.navigate", { url: `${base}?preset=${preset}&churn=1` });
      await sleep(500);
      const ready = await waitPlanet(page, { timeoutMs: 120_000 });
      await smooth();
      const meta = await page.eval(`({ viewport: [innerWidth, innerHeight], dpr: devicePixelRatio, screen: [screen.width, screen.height], gpu: __dshPlanet.stats()?.gpu ?? null, build: __dshPlanet.auto?.build ?? null })`).catch(() => ({}));
      const entry = { preset, loadMs: Date.now() - t0, ready, ...meta, scenarios: [] };
      lab.presets.push(entry);
      log(`\n[${preset}] ${ready.islands} 岛 ${ready.people} 人，载入到建完 ${(entry.loadMs / 1000).toFixed(1)} s${ready.timeout ? "（超时）" : ""} · ${meta.viewport?.join("×")} @${meta.dpr}`);
      for (const v of views) { entry.scenarios.push(await scenario(env, `lab-${preset}-${v}`, VIEWS[v], { warmMs: WARM, ms: MS })); save(); }
    }

    // each quality level forced (all seven: src/scene/index.js QUALITY), on the busy island view (the heaviest view people sit in)
    log("\n[画质档位] busy 预设、岛屿近景，每档强制一次");
    await page.send("Page.navigate", { url: `${base}?preset=busy&churn=1` });
    await sleep(500);
    await waitPlanet(page, { timeoutMs: 120_000 });
    await smooth();
    for (const level of [0, 1, 2, 3, 4, 5, 6]) {
      await page.eval(`__dshPlanet.engine.setQuality(${level}); true`);
      const r = await scenario(env, `lab-quality-${level}`, VIEWS.island, { warmMs: WARM, ms: MS, shot: false });
      lab.sweep.push({ level, ...r });
      save();
    }

    log("\n[拆解] busy 岛屿近景、最低一档（low），一次拿掉一样，看显卡时间花在哪");
    lab.breakdown = await breakdown(page, `${base}?preset=busy&churn=1`, smooth);
    save();
    await page.eval(`__dshPlanet.engine.setQuality("auto"); true`).catch(() => {});
    lab.pageErrors = await page.eval(`(__dshPlanet.errors ?? []).slice(-10).map((e) => String(e.message ?? e.error ?? JSON.stringify(e)).slice(0, 200))`).catch(() => []);
  } catch (err) {
    lab.error = String(err?.message ?? err);
    log(`实验台出错: ${lab.error}`);
  } finally {
    try { await browser?.send("Browser.close", {}, 5000); } catch { /* closed */ }
    page?.close(); browser?.close();
    try { proc.kill(); } catch { /* gone */ }
    await server.close();
    await sleep(1000);
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* Edge still holds a file: leave it in temp */ }
  }
  return lab;
}

/**
 * What the GPU time of a close-up at the lowest level goes to: one thing taken away at a time (moved off the
 * camera's layer, so the engine's own visibility switches do not bring it back), then the canvas without MSAA
 * (a page of its own: MSAA is chosen when the canvas is made). Each row: GPU ms (timer query, median of 12) and
 * the synchronous bench.
 */
const HIDE = {
  sea: `(o) => o.name === "sea" || o.name === "shore"`,
  sky: `(o) => o.name === "sky" || o.name === "atmosphere"`,
  people: `(o) => /^dsh-chars/.test(o.name)`,
  outlines: `(o) => /outline/.test(o.material?.customProgramCacheKey?.() ?? "")`,
  trees: `(o) => o.name === "cards"`,
};
async function gpuMedian(page) {
  await sleep(2500);
  const g = [];
  for (let i = 0; i < 12; i++) { g.push(await page.eval(`__dshPlanet.stats()?.quality?.gpuMs ?? null`)); await sleep(250); }
  const sorted = g.filter(Number.isFinite).sort((a, b) => a - b);
  const bench = await page.eval(`__dshPlanet.bench(40)?.avgMs ?? null`, 120_000).catch(() => null);
  return { gpuMs: sorted.length ? sorted[Math.floor(sorted.length / 2)] : null, benchMs: bench };
}
async function breakdown(page, url, smooth, level = "low") {
  const out = { level, rows: [] };
  const R = `__dshPlanet.engine.__render()`;
  const row = async (name, on, off) => {
    try {
      if (on) await page.eval(on);
      const m = await gpuMedian(page);
      out.rows.push({ name, ...m });
      log(`  ${name}: GPU ${m.gpuMs ?? "-"} ms，同步渲染 ${m.benchMs ?? "-"} ms`);
    } catch (err) {
      out.rows.push({ name, error: String(err?.message ?? err) });
    } finally {
      if (off) await page.eval(off).catch(() => {});
    }
  };
  const ready = async (extra = "") => {
    await page.send("Page.navigate", { url: url + extra });
    await sleep(500);
    await waitPlanet(page, { timeoutMs: 120_000 });
    await smooth();
    await page.eval(`__dshPlanet.engine.setQuality(${JSON.stringify(level)}); true`);
    await page.eval(VIEWS.island);
    await sleep(2500);
  };
  try {
    if (!(await page.eval(`typeof __dshPlanet.engine?.__render === "function"`).catch(() => false))) return { ...out, skipped: "this build has no __render" };
    await ready();
    await row("base");
    for (const [name, test] of Object.entries(HIDE)) {
      await row(`no-${name}`,
        `(() => { const r = ${R}; const t = ${test}; window.__perfHid = []; r.scene.traverse((o) => { if (t(o)) { window.__perfHid.push([o, o.layers.mask]); o.layers.mask = 0; } }); return window.__perfHid.length; })()`,
        `(() => { for (const [o, m] of window.__perfHid ?? []) o.layers.mask = m; window.__perfHid = []; })()`);
    }
    await row("no-shadows", `${R}.sun.castShadow = false`, `${R}.sun.castShadow = true`);
    const ratio = (k) => `(() => { const r = ${R}; const c = r.renderer.domElement; window.__perfPR ??= r.renderer.getPixelRatio(); r.renderer.setPixelRatio(window.__perfPR * ${k}); r.renderer.setSize(c.clientWidth, c.clientHeight, false); })()`;
    await row("half-res", ratio(0.5), `${ratio(1)}; window.__perfPR = undefined`);
    await ready("&aa=0");
    await row("no-msaa");
  } catch (err) {
    out.error = String(err?.message ?? err);
    log(`  拆解出错: ${out.error}`);
  }
  return out;
}

// ---------------------------------------------------------------- 2. the real DSH

function findDsh() {
  return opt("dsh") ?? [join(process.env.LOCALAPPDATA ?? "", "Programs\\DeepSeek Harness\\DeepSeek Harness.exe")].find((p) => existsSync(p)) ?? null;
}

function dshRunning(exe) {
  try {
    const out = execFileSync("tasklist", ["/FI", `IMAGENAME eq ${basename(exe)}`, "/FO", "CSV", "/NH"], { encoding: "utf8" });
    return out.toLowerCase().includes(basename(exe).toLowerCase());
  } catch {
    return false;
  }
}

/** DSH starts in the tray (hidden: nothing is drawn). Starting it again makes the running one show its window. */
function showDsh(exe) {
  spawn(exe, [], { stdio: "ignore", detached: true }).unref();
}

/** Working conversations in a DSH that has the DevTools port (one without it cannot be asked: 0). */
async function busyConversations() {
  if (!(await targets(DSH_PORT)).length) return 0;
  let page = null;
  try {
    page = await connectPage(DSH_PORT, (t) => t.url.startsWith("dsh-app://"), { timeoutMs: 5000 });
    return await page.eval(`(__dshPlanet?.world?.people ?? []).filter((p) => p.state === "working" || p.state === "waiting").length`);
  } catch {
    return 0;
  } finally {
    page?.close();
  }
}

/** The window shown, and still shown a moment later (a DSH just started can hide itself to the tray once more). */
async function ensureVisible(page, exe) {
  const vis = () => page.eval(`document.visibilityState`).catch(() => "hidden");
  for (let i = 0; i < 4; i++) {
    if (await vis() === "visible") {
      await sleep(1500);
      if (await vis() === "visible") return true;
    }
    showDsh(exe);
    await sleep(3000);
  }
  return false;
}

/** A DSH view; measured again once when the window was hidden or nothing was drawn. */
async function dshScenario(env, name, view, opts) {
  const r = await scenario(env, name, view, opts);
  if (!r.hidden && !r.frames?.stalled) return r;
  env.log(`  ${name}: 窗口不可见，叫出来重测一次`);
  await ensureVisible(env.page, env.exe);
  return { ...(await scenario(env, name, view, opts)), retried: true };
}

async function runDsh() {
  log("\n== 2. 真实 DSH ==");
  const exe = findDsh();
  if (!exe) { log("没找到 DeepSeek Harness（用 --dsh 指定 exe）：跳过"); return { skipped: "no DSH" }; }
  const dsh = { exe: tidy(exe), scenarios: [], agents: null, errors: [], notes: [] };
  report.dsh = dsh;
  if (flag("install")) {
    // (a newly linked package needs a fresh DSH: install while it is not running)
    if (dshRunning(exe)) {
      if (!flag("restart-dsh")) { log("--install 要先关掉 DSH：请从托盘退出 DSH，或者再加 --restart-dsh。跳过真实 DSH。"); return { skipped: "--install while DSH is running" }; }
      const busy = await busyConversations();
      if (busy > 0) { log(`DSH 里有 ${busy} 个对话正在干活，不去关它。等它们干完再运行。跳过真实 DSH。`); return { skipped: "conversations are working" }; }
      log("关掉正在运行的 DSH（--restart-dsh）…");
      try { execFileSync("taskkill", ["/IM", basename(exe), "/T", "/F"], { stdio: "ignore" }); } catch { /* already gone */ }
      for (let i = 0; i < 20 && dshRunning(exe); i++) await sleep(500);
    }
    ensureBuild();
    log("构建 lib/ 并把这个仓库的星球插件链接进 DSH …");
    execFileSync(process.execPath, ["tools/build.mjs", "--release"], { cwd: ROOT, stdio: "inherit" });
    try {
      execFileSync(process.execPath, ["tools/dev-install.mjs", "install", "."], { cwd: ROOT, stdio: ["ignore", "inherit", "pipe"] });
    } catch (err) {
      const why = String(err.stderr ?? err.message ?? err);
      // (a copy from the plugin market is a real folder there: dev-install will not replace it)
      log(/real directory/.test(why)
        ? "这台 DSH 里的星球插件是从插件市场装的，脚本不替换它：先在 DSH 的插件管理里卸载星球插件，再运行 --install。跳过真实 DSH。"
        : `没能把星球插件链接进 DSH：${why.trim().split("\n").pop()}。跳过真实 DSH。`);
      return { ...dsh, skipped: "dev-install failed" };
    }
    dsh.installed = true;
  }
  if (!(await targets(DSH_PORT)).length) {
    if (dshRunning(exe)) {
      if (!flag("restart-dsh")) {
        log("DSH 正在运行，但不是脚本打开的（没有调试端口）。请从托盘退出 DSH 再运行，或者加 --restart-dsh 让脚本强制关掉它重开。跳过真实 DSH。");
        return { skipped: "DSH already running without the DevTools port" };
      }
      log("按 --restart-dsh 关掉正在运行的 DSH …");
      try { execFileSync("taskkill", ["/IM", basename(exe), "/T", "/F"], { stdio: "ignore" }); } catch { /* already gone */ }
      for (let i = 0; i < 20 && dshRunning(exe); i++) await sleep(500);
    }
    log("用调试端口启动 DSH …");
    spawn(exe, [`--remote-debugging-port=${DSH_PORT}`], { stdio: "ignore", detached: true }).unref();
  } else {
    log("DSH 已经开着调试端口，直接接上");
  }
  const page = await connectPage(DSH_PORT, (t) => t.url.startsWith("dsh-app://"), { timeoutMs: 90_000 });
  const v = await version(DSH_PORT);
  const browser = await connect(v.webSocketDebuggerUrl);
  dsh.electron = v?.["User-Agent"]?.match(/dsh-desktop\/\S+|Electron\/\S+/g)?.join(" ") ?? null;
  dsh.gpu = await gpuInfo(browser);
  await page.send("Page.enable");
  await page.send("Performance.enable");
  await page.send("Runtime.enable");
  page.on("Runtime.exceptionThrown", (e) => { if (dsh.errors.length < 30) dsh.errors.push(String(e.exceptionDetails?.exception?.description ?? e.exceptionDetails?.text).split("\n")[0].slice(0, 300)); });

  let ok = false;
  for (let i = 0; i < 90 && !ok; i++) { ok = await page.eval(`!!window.__dshPlanet`).catch(() => false); if (!ok) await sleep(1000); }
  if (!ok) { log("DSH 里没有星球插件（没装或被停用）：加 --install 让脚本装上这个仓库的版本。跳过"); page.close(); browser.close(); return { ...dsh, skipped: "dsh-planet is not loaded in DSH" }; }
  if (!(await page.eval(`!!window.__dshPlanet.auto`))) { log("DSH 里的星球插件太旧（没有自动化接口）：加 --install 让脚本装上这个仓库的版本。跳过"); page.close(); browser.close(); return { ...dsh, skipped: "dsh-planet too old (no __dshPlanet.auto)" }; }
  dsh.build = await page.eval(`__dshPlanet.auto.build`);
  if (!(await ensureVisible(page, exe))) dsh.notes.push("DSH 的窗口没能显示出来：画面不刷新，数据无效");

  const env = { page, browser, log, exe, dsh, shotsDir: SHOTS ? join(OUT, "shots") : null, beforeEach: () => ensureVisible(page, exe) };
  const oldPower = await page.eval(`__dshPlanet.auto.power("smooth")`);
  dsh.powerModeBefore = oldPower;
  const created = [];
  try {
    const t0 = Date.now();
    await page.eval(`__dshPlanet.auto.open()`);
    const ready = await waitPlanet(page, { timeoutMs: 120_000 });
    dsh.openMs = Date.now() - t0;
    dsh.ready = ready;
    dsh.meta = await page.eval(`({ viewport: [innerWidth, innerHeight], dpr: devicePixelRatio, screen: [screen.width, screen.height], gpu: __dshPlanet.stats()?.gpu ?? null })`);
    log(`星球: ${ready.islands} 岛 ${ready.people} 人，打开到建完 ${(dsh.openMs / 1000).toFixed(1)} s${ready.timeout ? "（超时）" : ""} · ${dsh.meta.viewport.join("×")} @${dsh.meta.dpr}`);

    for (const view of QUICK ? ["overview", "island", "tour"] : ["overview", "island", "night", "tour"]) {
      dsh.scenarios.push(await dshScenario(env, `dsh-idle-${view}`, VIEWS[view], { warmMs: WARM, ms: MS }));
      save();
    }

    if (AGENTS > 0) {
      dsh.agents = await runAgents(env, created);
    } else {
      log("--agents 0：不发消息");
    }
  } catch (err) {
    dsh.error = String(err?.message ?? err);
    log(`真实 DSH 出错: ${dsh.error}`);
  } finally {
    // (stopping a conversation that is still thinking can take a while: archived with stop, 30 s each at most)
    let archived = 0;
    for (const id of created) {
      try { if (await page.eval(`__dshPlanet.auto.archive(${JSON.stringify(id)}).then((r) => r?.ok !== false)`, 30_000)) archived++; } catch (err) { dsh.notes.push(`没能归档测试对话：${err.message}`); }
    }
    if (created.length) log(`归档了 ${archived}/${created.length} 个测试对话（DSH 的「已归档」里能找回）${archived < created.length ? "；没归档的在测试项目 dsh-planet-perf 里，可以手动停掉" : ""}`);
    try { await page.eval(`__dshPlanet.closeChat?.(); __dshPlanet.setHour(null); __dshPlanet.overview(); __dshPlanet.auto.power(${JSON.stringify(oldPower)}); true`, 15_000); } catch { dsh.notes.push("没能把星球的省电模式改回去（页面没响应）"); }
    dsh.pageErrors = await page.eval(`(__dshPlanet.errors ?? []).slice(-10).map((e) => String(e.message ?? e.error ?? JSON.stringify(e)).slice(0, 200))`, 15_000).catch(() => []);
    save();
    page.close(); browser.close();
    log("DSH 还开着（带调试端口）。测完从托盘退出，再正常打开。");
  }
  return dsh;
}

// (a plain copying task: a thinking model has nothing to think about. The first version asked for an idiom per
// number, and one DSH thought about that for half an hour without writing a line.)
// --task idioms: that first task again (to catch the page freezing while a model thinks for long)
const TASK = opt("task", "copy");
const prompt = (i) => TASK === "idioms"
  ? `这是 dsh-planet 星球插件的自动性能测试（第 ${i} 个）。请直接回答，不要调用任何工具，也不要读写文件。请从 1 写到 ${LINES}，每行一个数字，数字后面跟一个和它有关的四字词语。`
  : `这是 dsh-planet 星球插件的自动性能测试（第 ${i} 个）。不用思考，也不要调用任何工具或读写文件，直接输出：` +
    `从第 1 行写到第 ${LINES} 行，每行只写「第 N 行：星球性能测试」，N 是行号。`;

/**
 * How long the page takes to answer, every second while it runs: a long answer means its main thread was busy
 * (DSH and the planet share it). { samples, maxMs, over1s, over5s, blockedMs, worst: [{ at, ms }] }
 */
function startProbe(page) {
  const r = { samples: 0, maxMs: 0, over1s: 0, over5s: 0, blockedMs: 0, worst: [] };
  let on = true;
  const loop = (async () => {
    while (on) {
      const t = Date.now();
      try { await page.eval("1", 600_000); } catch { /* closed */ }
      const ms = Date.now() - t;
      r.samples++;
      r.maxMs = Math.max(r.maxMs, ms);
      if (ms > 1000) {
        r.over1s++;
        r.blockedMs += ms;
        r.worst.push({ at: new Date(t).toISOString().slice(11, 19), ms });
        r.worst.sort((a, b) => b.ms - a.ms).splice(8);
        if (ms > 5000) { r.over5s++; log(`  ⚠ DSH 页面 ${(ms / 1000).toFixed(1)} s 没响应`); }
      }
      await sleep(1000);
    }
  })();
  return { result: r, async stop() { on = false; await Promise.race([loop, sleep(5000)]); return r; } };
}

async function runAgents(env, created) {
  const { page, log } = env;
  const out = { requested: AGENTS, lines: LINES, started: 0, project: null, scenarios: [], timeline: [], unanswered: 0 };
  env.dsh.agents = out;
  log(`\n[agents] 在测试项目里开 ${AGENTS} 个对话，各发一条长的照抄任务（不用工具）`);
  const dir = join(homedir(), "dsh-planet-perf");
  mkdirSync(dir, { recursive: true });
  const norm = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  let ws = (await page.eval(`__dshPlanet.auto.projects()`)).find((p) => norm(p.path) === norm(dir));
  if (!ws) {
    const r = await page.eval(`__dshPlanet.auto.newProject(${JSON.stringify(dir)})`);
    if (!r?.ok) throw new Error(`没能建测试项目 ${dir}: ${r?.error ?? "?"}`);
    ws = { workspaceId: r.workspaceId };
    out.projectCreated = true;
  }
  out.project = tidy(dir);

  // what the main thread does meanwhile: a sampling profile (kept when the page stopped answering) and the probe
  const probe = startProbe(page);
  let profiling = false;
  try { await page.send("Profiler.enable"); await page.send("Profiler.setSamplingInterval", { interval: 5000 }); await page.send("Profiler.start"); profiling = true; } catch { /* no profiler */ }
  try {
    for (let i = 1; i <= AGENTS; i++) {
      const id = await page.eval(`__dshPlanet.auto.newSession(${JSON.stringify(ws.workspaceId)})`);
      created.push(id);
      await page.eval(`__dshPlanet.auto.send(${JSON.stringify(id)}, ${JSON.stringify(prompt(i))})`);
    }
    // (a page that does not answer within 20 s counts as unanswered; the run goes on)
    const states = async () => {
      const st = await page.eval(`(() => { const ids = ${JSON.stringify(created)}; const ps = __dshPlanet.world?.people ?? []; return ids.map((id) => ps.find((p) => p.id === id)?.state ?? "missing"); })()`, 20_000).catch(() => null);
      if (!st) out.unanswered++;
      return st ?? [];
    };
    const t0 = Date.now();
    let st = await states();
    while (Date.now() - t0 < 60_000 && !st.includes("working")) { await sleep(1000); st = await states(); }
    out.started = st.filter((s) => s === "working").length;
    out.startMs = Date.now() - t0;
    log(`  ${out.started}/${AGENTS} 个开始干活（${(out.startMs / 1000).toFixed(1)} s）: ${st.join(" ")}`);
    if (!out.started) { out.note = "没有对话开始干活（模型没配好？没登录？）"; log(`  ${out.note}`); return out; }

    // their island (the test project), then the planet, then a conversation window over the planet
    const islandOf = `(() => { const p = (__dshPlanet.world?.people ?? []).find((x) => x.id === ${JSON.stringify(created[0])}); if (!p) return false; __dshPlanet.setHour(12); __dshPlanet.focus(p.islandId); return true; })()`;
    out.scenarios.push(await dshScenario(env, "dsh-agents-island", islandOf, { warmMs: WARM, ms: MS })); save();
    out.scenarios.push(await dshScenario(env, "dsh-agents-overview", VIEWS.overview, { warmMs: WARM, ms: MS })); save();
    const chat = `(() => { __dshPlanet.overview(); __dshPlanet.openChat(${JSON.stringify(created[0])}); window.__perfTeardown = () => __dshPlanet.closeChat(${JSON.stringify(created[0])}); return true; })()`;
    out.scenarios.push(await dshScenario(env, "dsh-agents-chat", chat, { warmMs: WARM + 1500, ms: MS })); save();
    out.scenarios.push(await dshScenario(env, "dsh-agents-tour", VIEWS.tour, { warmMs: WARM, ms: MS })); save();

    // until they are done, but not for long (--agent-wait): the rest are stopped when they are archived
    const t1 = Date.now();
    st = await states();
    while (Date.now() - t1 < AGENT_WAIT && st.some((s) => s === "working")) {
      out.timeline.push({ s: Math.round((Date.now() - t0) / 1000), states: st });
      await sleep(5000);
      st = await states();
    }
    out.doneMs = Date.now() - t0;
    out.finalStates = st;
    out.stillWorking = st.filter((s) => s === "working").length;
    log(`  结束状态: ${st.join(" ") || "（页面没响应）"}（从发消息起 ${(out.doneMs / 1000).toFixed(0)} s）${out.stillWorking ? `，${out.stillWorking} 个还在干活，归档时停掉` : ""}`);
    out.scenarios.push(await dshScenario(env, "dsh-after-overview", VIEWS.overview, { warmMs: WARM, ms: MS })); save();
    return out;
  } finally {
    out.responsiveness = await probe.stop();
    if (profiling) {
      try {
        const { profile } = await page.send("Profiler.stop", {}, 60_000);
        if (out.responsiveness.maxMs > 2000) {
          writeFileSync(join(OUT, "dsh-agents.cpuprofile"), JSON.stringify(profile));
          out.profile = "dsh-agents.cpuprofile";
        }
      } catch { /* the page went away */ }
    }
    save();
  }
}

// ---------------------------------------------------------------- run

async function main() {
  log(`dsh-planet 性能测试 → ${OUT}`);
  log(`机器: ${report.machine.cpu} · ${report.machine.gpus.map((g) => g.name).join(" / ")} · 内存 ${report.machine.memoryGB} GB${report.machine.onBattery ? " · 用电池（结果会偏低，最好插电）" : ""}`);

  try {
    if (!flag("dsh-only")) report.lab = await runLab();
    save();
    if (!flag("lab-only")) report.dsh = await runDsh();
  } catch (err) {
    report.notes.push(`中止: ${err?.stack ?? err}`);
    log(`中止: ${err?.stack ?? err}`);
  } finally {
    report.partial = false;
    save();
    try {
      execFileSync("powershell", ["-NoProfile", "-Command", `Compress-Archive -Path '${OUT}\\*' -DestinationPath '${OUT}.zip' -Force`], { stdio: "ignore" });
      log(`\n完成。看 ${join(OUT, "report.md")}，带回来的是 ${OUT}.zip`);
    } catch {
      log(`\n完成。看 ${join(OUT, "report.md")}（没能打 zip，直接带整个文件夹）`);
    }
  }
  process.exit(0);
}

await main();

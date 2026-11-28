import { execFile, spawn } from "node:child_process";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, posix, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

const exec = promisify(execFile);
const VIEWPORT = { width: 1080, height: 700 };
const DEADLINE_MS = 14_000; // leave the rest of the 15-second budget to stop the browser
const PREFIX = "dsh-planet-island-";
const EDGE = ["msedge.exe", "Microsoft", "Edge"];
const CHROME = ["chrome.exe", "Google", "Chrome"];
let capturing = false;

export class IslandCaptureError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = "IslandCaptureError";
    this.code = code;
  }
}

const windowsTool = (exe) => join(process.env.SystemRoot ?? "C:\\Windows", "System32", exe);
const exists = (path) => stat(path).then((entry) => entry.isFile(), () => false);

async function registryPaths(exe) {
  return (await Promise.all(["HKCU\\SOFTWARE", "HKLM\\SOFTWARE", "HKLM\\SOFTWARE\\WOW6432Node"].map(async (base) => {
    const key = `${base}\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${exe}`;
    try {
      const { stdout } = await exec(windowsTool("reg.exe"), ["query", key, "/ve"], { windowsHide: true, timeout: 500, maxBuffer: 16_384 });
      const raw = /REG_(?:EXPAND_)?SZ\s+([^\r\n]+)/u.exec(stdout)?.[1].trim();
      const path = raw?.replace(/^"|"$/gu, "").replace(/%([^%]+)%/gu, (token, key) => process.env[key] ?? token);
      return path && isAbsolute(path) && basename(path).toLowerCase() === exe ? path : null;
    } catch { return null; }
  }))).filter(Boolean);
}

/**
 * Where Chrome, Chromium and Edge usually live on macOS and Linux (most likely first). Snap builds are
 * left out: their private /tmp hides the profile's DevToolsActivePort from us. CHROME_PATH (the usual
 * override) comes first on every platform.
 */
export function posixBrowserPaths(platform = process.platform, env = process.env) {
  if (platform === "darwin") {
    const apps = [["Google Chrome.app", "Google Chrome"], ["Chromium.app", "Chromium"], ["Microsoft Edge.app", "Microsoft Edge"]];
    const roots = ["/Applications", ...(env.HOME ? [posix.join(env.HOME, "Applications")] : [])];
    return apps.flatMap(([app, exe]) => roots.map((root) => posix.join(root, app, "Contents", "MacOS", exe)));
  }
  return [
    "/usr/bin/google-chrome-stable", "/usr/bin/google-chrome", "/opt/google/chrome/chrome",
    "/usr/bin/chromium", "/usr/bin/chromium-browser",
    "/usr/bin/microsoft-edge-stable", "/usr/bin/microsoft-edge", "/opt/microsoft/msedge/msedge",
  ];
}

async function findBrowsers() {
  if (typeof WebSocket === "undefined") return [];
  const override = process.env.CHROME_PATH;
  const first = override && isAbsolute(override) && await exists(override) ? [override] : [];
  if (process.platform !== "win32") {
    // (on Linux under WSL this usually finds nothing: the AI then gets the text map)
    const found = [];
    for (const path of posixBrowserPaths()) if (!first.includes(path) && await exists(path)) found.push(path);
    return [...first, ...found].slice(0, 3);
  }
  const roots = new Set([process.env.ProgramW6432, process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA]);
  roots.delete(undefined);
  return [...first, ...(await Promise.all([CHROME, EDGE].map(async ([exe, vendor, product]) => {
    const paths = [...roots].map((root) => join(root, vendor, product, "Application", exe));
    for (const path of paths) if (await exists(path)) return path;
    for (const path of await registryPaths(exe)) if (await exists(path)) return path;
    return null;
  }))).filter((path) => path && !first.includes(path))];
}

function waitFor(promise, signal) {
  return new Promise((accept, reject) => {
    const abort = () => reject(signal.reason);
    promise.then(accept, reject).finally(() => signal.removeEventListener("abort", abort));
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
  });
}

function launch(exe, profile) {
  const child = spawn(exe, [
    "--headless=new", `--user-data-dir=${profile}`,
    "--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1",
    "--no-first-run", "--no-default-browser-check", "--disable-background-networking", "--disable-component-update",
    "--disable-extensions", "--disable-sync", "--no-proxy-server", "--hide-scrollbars",
    "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
    // (Chrome will not start as root on Linux without it, e.g. a Host in a container or as WSL's root)
    ...(process.platform === "linux" && process.getuid?.() === 0 ? ["--no-sandbox"] : []),
    "about:blank",
  ], { shell: false, windowsHide: true, stdio: "ignore" });
  const ended = new Promise((done) => {
    child.once("error", done);
    child.once("exit", (code) => done(new Error(`headless browser exited (${code ?? "terminated"})`)));
  });
  return { child, ended };
}

async function debuggerUrl(profile, ended, signal) {
  const path = join(profile, "DevToolsActivePort");
  for (;;) {
    signal.throwIfAborted();
    try {
      const [rawPort, endpoint] = (await readFile(path, "utf8")).trim().split(/\r?\n/u);
      const port = Number(rawPort);
      if (Number.isInteger(port) && port > 0 && port <= 65535 && /^\/devtools\/browser\/[\da-z-]+$/iu.test(endpoint)) {
        return `ws://127.0.0.1:${port}${endpoint}`;
      }
    } catch (error) {
      if (error.code !== "ENOENT" && error.code !== "EBUSY") throw error;
    }
    const error = await Promise.race([delay(40, undefined, { signal }), ended]);
    if (error) throw error;
  }
}

function cdpConnection(url) {
  const socket = new WebSocket(url);
  const pending = new Map();
  let nextId = 0, network;
  const ready = new Promise((accept, reject) => {
    socket.addEventListener("open", accept, { once: true });
    socket.addEventListener("error", () => reject(new Error("CDP socket could not open")), { once: true });
    socket.addEventListener("close", () => reject(new Error("CDP socket closed before opening")), { once: true });
  });

  function rejectCommands(error) {
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  }

  function send(method, params = {}, sessionId) {
    return new Promise((accept, reject) => {
      if (socket.readyState !== WebSocket.OPEN) { reject(new Error("CDP socket is closed")); return; }
      const id = ++nextId;
      pending.set(id, { accept, reject });
      try { socket.send(JSON.stringify({ id, method, params, sessionId })); }
      catch (error) { pending.delete(id); reject(error); }
    });
  }

  socket.addEventListener("close", () => rejectCommands(new Error("CDP socket closed")));
  socket.addEventListener("error", () => rejectCommands(new Error("CDP socket failed")));
  socket.addEventListener("message", ({ data }) => {
    let message;
    try { message = JSON.parse(data); }
    catch { rejectCommands(new Error("invalid CDP response")); return; }
    if (!message || typeof message !== "object") return;
    const command = pending.get(message.id);
    if (command) {
      pending.delete(message.id);
      if (message.error) command.reject(new Error(message.error.message));
      else command.accept(message.result);
    }
    if (network && message.method === "Fetch.requestPaused" && message.sessionId === network.sessionId) {
      const { requestId, request } = message.params;
      const allowed = URL.parse(request.url)?.origin === network.origin;
      const method = allowed ? "Fetch.continueRequest" : "Fetch.failRequest";
      const params = allowed ? { requestId } : { requestId, errorReason: "BlockedByClient" };
      send(method, params, network.sessionId).catch(rejectCommands);
    }
  });
  return {
    ready, send,
    async restrictOrigin(sessionId, origin) {
      network = { sessionId, origin };
      await send("Fetch.enable", { patterns: [{ urlPattern: "http://*" }, { urlPattern: "https://*" }] }, sessionId);
    },
    close() { socket.close(); },
  };
}

async function stopBrowser(run, cdp) {
  if (!run) return;
  const { child, ended } = run;
  const running = () => child.pid && child.exitCode === null && child.signalCode === null;
  if (running() && cdp) {
    cdp.send("Browser.close").catch(() => {});
    await Promise.race([ended, delay(200)]);
  }
  if (running()) {
    if (process.platform !== "win32") child.kill("SIGKILL");
    else {
      try { await exec(windowsTool("taskkill.exe"), ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, timeout: 600 }); }
      catch { if (running()) child.kill(); }
    }
    await Promise.race([ended, delay(100)]);
  }
  cdp?.close();
}

async function cleanUp(run, cdp, profile, root) {
  try { await stopBrowser(run, cdp); }
  finally {
    if (profile && dirname(profile) === root && basename(profile).startsWith(PREFIX)) {
      await rm(profile, { recursive: true, force: true, maxRetries: 2, retryDelay: 40 }).catch(() => {});
    }
  }
}

async function draw(cdp, url, angles, viewport, signal) {
  const send = (method, params, sessionId) => waitFor(cdp.send(method, params, sessionId), signal);
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const page = (method, params) => send(method, params, sessionId);
  await waitFor(cdp.restrictOrigin(sessionId, url.origin), signal);
  await page("Emulation.setDeviceMetricsOverride", { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: false });
  const navigation = await page("Page.navigate", { url: url.href });
  if (navigation.errorText) throw new Error(navigation.errorText);

  async function evaluate(expression) {
    const result = await page("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  }

  for (;;) {
    let state;
    try {
      state = await evaluate("({ origin: location.origin, ready: window.islandCapture?.ready === true, error: window.islandCapture?.error })");
    } catch (error) {
      if (!/execution context|Cannot find context/iu.test(error.message)) throw error;
    }
    if (state && state.origin !== "null" && state.origin !== url.origin) throw new Error("island renderer moved to a different origin");
    if (state?.error) throw new Error(String(state.error));
    if (state?.ready && state.origin === url.origin) break;
    await delay(50, undefined, { signal });
  }

  const images = [], origin = JSON.stringify(url.origin);
  for (const index of angles) {
    await evaluate(`(async () => {
      if (location.origin !== ${origin}) throw new Error("island renderer moved to a different origin");
      await window.islandCapture.setAngle(${index});
      if (window.islandCapture.error) throw new Error(window.islandCapture.error);
      if (location.origin !== ${origin}) throw new Error("island renderer moved to a different origin");
    })()`);
    const { data } = await page("Page.captureScreenshot", { format: "png", fromSurface: true, captureBeyondViewport: false });
    if (await evaluate("location.origin") !== url.origin) throw new Error("island renderer moved to a different origin");
    images.push(Buffer.from(data, "base64"));
  }
  return images;
}

async function drawAsset(cdp, url, viewport, signal) {
  const send = (method, params, sessionId) => waitFor(cdp.send(method, params, sessionId), signal);
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const page = (method, params) => send(method, params, sessionId);
  await waitFor(cdp.restrictOrigin(sessionId, url.origin), signal);
  await page("Emulation.setDeviceMetricsOverride", { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: false });
  const navigation = await page("Page.navigate", { url: url.href });
  if (navigation.errorText) throw new Error(navigation.errorText);

  async function evaluate(expression) {
    const result = await page("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  }

  for (;;) {
    let state;
    try {
      state = await evaluate("({ origin: location.origin, ready: window.assetCapture?.ready === true, error: window.assetCapture?.error })");
    } catch (error) {
      if (!/execution context|Cannot find context/iu.test(error.message)) throw error;
    }
    if (state && state.origin !== "null" && state.origin !== url.origin) throw new Error("asset renderer moved to a different origin");
    if (state?.error) throw new Error(String(state.error));
    if (state?.ready && state.origin === url.origin) break;
    await delay(50, undefined, { signal });
  }

  const { data } = await page("Page.captureScreenshot", { format: "png", fromSurface: true, captureBeyondViewport: false });
  if (await evaluate("location.origin") !== url.origin) throw new Error("asset renderer moved to a different origin");
  return Buffer.from(data, "base64");
}

async function withBrowser(rawUrl, signal, runCapture, deadlineMs = DEADLINE_MS) {
  const url = URL.parse(rawUrl);
  if (!url || url.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || url.username || url.password) {
    throw new IslandCaptureError("render_failed", "岛屿渲染地址必须是本机 HTTP");
  }
  if (capturing) throw new IslandCaptureError("capture_busy", "另一张岛屿截图正在生成");
  const timeout = AbortSignal.timeout(deadlineMs);
  const deadline = signal ? AbortSignal.any([timeout, signal]) : timeout;
  const root = resolve(tmpdir());
  capturing = true;
  let profile, run, cdp, connected = false;
  try {
    const executables = await waitFor(findBrowsers(), deadline);
    if (!executables.length) throw new IslandCaptureError("browser_unavailable", "没有找到可用的 Chrome、Chromium 或 Edge");
    for (const [index, exe] of executables.entries()) {
      try {
        deadline.throwIfAborted();
        profile = await mkdtemp(join(root, PREFIX));
        deadline.throwIfAborted();
        run = launch(exe, profile);
        const startup = index + 1 < executables.length ? AbortSignal.any([deadline, AbortSignal.timeout(4000)]) : deadline;
        cdp = cdpConnection(await debuggerUrl(profile, run.ended, startup));
        await waitFor(cdp.ready, startup);
        connected = true;
        break;
      } catch (error) {
        if (index + 1 === executables.length || deadline.aborted) throw error;
        await cleanUp(run, cdp, profile, root);
        run = cdp = profile = undefined;
      }
    }
    return await runCapture(cdp, url, deadline);
  } catch (error) {
    if (error instanceof IslandCaptureError) throw error;
    let message = String(error?.message ?? error).slice(0, 240);
    if (signal?.aborted) message = "岛屿截图已取消";
    else if (timeout.aborted) message = connected ? "岛屿截图超时" : "浏览器启动超时";
    throw new IslandCaptureError(connected || signal?.aborted ? "render_failed" : "browser_unavailable", message, error);
  } finally {
    try { await cleanUp(run, cdp, profile, root); }
    finally { capturing = false; }
  }
}

/** Capture up to four (or up to six free-camera shots) views from the local island renderer in a disposable browser. */
export async function captureIsland(rawUrl, angles = [0, 1, 2], { signal, viewport = VIEWPORT, maxAngles = 4 } = {}) {
  const views = Array.isArray(angles) ? [...angles] : [];
  const cap = Number.isInteger(maxAngles) && maxAngles >= 1 ? Math.min(6, maxAngles) : 4;
  if (views.length < 1 || views.length > cap || views.some((index) => !Number.isSafeInteger(index) || index < 0)) {
    throw new IslandCaptureError("render_failed", `需要 1–${cap} 个有效的相机角度`);
  }
  const budgetMs = views.length > 4 ? 22_000 : DEADLINE_MS;
  return withBrowser(rawUrl, signal, (cdp, url, deadline) => draw(cdp, url, views, viewport, deadline), budgetMs);
}

/** Capture a single 4-view contact sheet PNG from the local asset renderer in a disposable browser. */
export async function captureAsset(rawUrl, { signal, viewport = { width: 1200, height: 900 } } = {}) {
  return withBrowser(rawUrl, signal, (cdp, url, deadline) => drawAsset(cdp, url, viewport, deadline));
}

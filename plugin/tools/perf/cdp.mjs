// A minimal Chrome DevTools Protocol client: Node 22+ (global WebSocket and fetch), no packages.
//   const port = 9334;
//   const page = await connectPage(port, (t) => t.url.startsWith("dsh-app://"));
//   await page.eval("1 + 1")  // → 2
//   page.close();

/** The targets a browser at this port shows (pages, workers…), or [] when nothing listens there. */
export async function targets(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(3000) });
    return res.ok ? await res.json() : [];
  } catch {
    return [];
  }
}

/** The browser's own endpoint (for SystemInfo), or null. */
export async function version(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(3000) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/** Open a CDP session on a WebSocket URL. */
export function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let next = 1;
    const waiting = new Map();
    const listeners = new Map();
    const session = {
      /** send a CDP method; resolves with its result, rejects with its error */
      send(method, params = {}, timeoutMs = 60_000) {
        const id = next++;
        ws.send(JSON.stringify({ id, method, params }));
        return new Promise((ok, fail) => {
          const timer = setTimeout(() => { waiting.delete(id); fail(new Error(`${method}: no answer in ${timeoutMs} ms`)); }, timeoutMs);
          waiting.set(id, { ok, fail, timer, method });
        });
      },
      /** listen to an event; returns a function that stops listening */
      on(event, fn) {
        if (!listeners.has(event)) listeners.set(event, new Set());
        listeners.get(event).add(fn);
        return () => listeners.get(event)?.delete(fn);
      },
      /**
       * Evaluate an expression in the page (awaits promises) and return its value (JSON-able).
       * A thrown error comes back as a rejected promise with the page's message.
       */
      async eval(expression, timeoutMs = 60_000) {
        const out = await session.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, timeout: timeoutMs }, timeoutMs + 5000);
        if (out.exceptionDetails) {
          const d = out.exceptionDetails;
          throw new Error(d.exception?.description?.split("\n")[0] ?? d.text ?? "evaluation failed");
        }
        return out.result?.value;
      },
      close() { try { ws.close(); } catch { /* already gone */ } },
      get open() { return ws.readyState === WebSocket.OPEN; },
    };
    ws.addEventListener("open", () => resolve(session));
    ws.addEventListener("error", (e) => reject(new Error(`CDP connection failed: ${e.message ?? wsUrl}`)));
    ws.addEventListener("close", () => {
      for (const { fail, timer, method } of waiting.values()) { clearTimeout(timer); fail(new Error(`${method}: connection closed`)); }
      waiting.clear();
    });
    ws.addEventListener("message", (e) => {
      const msg = JSON.parse(typeof e.data === "string" ? e.data : Buffer.from(e.data).toString("utf8"));
      if (msg.id) {
        const w = waiting.get(msg.id);
        if (!w) return;
        waiting.delete(msg.id);
        clearTimeout(w.timer);
        if (msg.error) w.fail(new Error(`${w.method}: ${msg.error.message}`));
        else w.ok(msg.result);
      } else if (msg.method) {
        for (const fn of listeners.get(msg.method) ?? []) fn(msg.params);
      }
    });
  });
}

/** Wait for a page target that matches, then connect to it. */
export async function connectPage(port, match, { timeoutMs = 60_000 } = {}) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const page = (await targets(port)).find((t) => t.type === "page" && match(t));
    if (page) return connect(page.webSocketDebuggerUrl);
    await sleep(500);
  }
  throw new Error(`no matching page on port ${port} within ${timeoutMs} ms`);
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const WALLET = "/api/dsh-planet/wallet";
const MISSING_DELAY = 5 * 60_000;
const EARNED_KEYS = ["in", "out", "cacheRead", "cacheWrite", "total"];
const SETTINGS_KEYS = ["multiplier", "infinite"];
export const WALLET_MULTIPLIER = Object.freeze({ min: 0.001, max: 1000 });

const fullNumber = new Intl.NumberFormat("zh-CN");
const shortNumber = new Intl.NumberFormat("zh-CN", { notation: "compact", maximumFractionDigits: 2 });
const isCounter = (n) => Number.isInteger(n) && n >= 0;
const validMultiplier = (n) => Number.isFinite(n) && n >= WALLET_MULTIPLIER.min && n <= WALLET_MULTIPLIER.max;
const failed = (error) => ({ ok: false, error });

export function formatToken(value, compact = false) {
  return Number.isFinite(value) ? (compact ? shortNumber : fullNumber).format(value) : "—";
}

export function parseTokenMultiplier(text) {
  if (typeof text !== "string" || !text.trim()) return null;
  const value = Number(text);
  return validMultiplier(value) ? value : null;
}

function readWallet(value) {
  if (!value || typeof value !== "object") return null;
  const { earned, multiplier, infinite, spent, balance } = value;
  if (!earned || !EARNED_KEYS.every((key) => isCounter(earned[key])) || !validMultiplier(multiplier)
      || typeof infinite !== "boolean" || !isCounter(spent)
      || (infinite ? balance !== null : !Number.isInteger(balance))) return null;
  return { earned: Object.fromEntries(EARNED_KEYS.map((key) => [key, earned[key]])), multiplier, infinite, spent, balance };
}

/** Serialize requests on this client so an earlier poll cannot overwrite a saved setting. */
export function startWalletSync({ onState, fetchImpl = (url, init) => fetch(url, init), ms = 3000 } = {}) {
  const controller = new AbortController(), { signal } = controller;
  let timer, queue = Promise.resolve(), wallet = null, signature = "null", missing = false;
  const enqueue = (fn) => {
    const next = queue.then(fn);
    queue = next.catch(() => {});
    return next;
  };
  const publish = (next) => {
    const key = JSON.stringify(next);
    if (key === signature || signal.aborted) return;
    signature = key;
    wallet = next;
    onState?.(wallet);
  };

  async function request(url, options) {
    if (signal.aborted) return failed("钱包已关闭。");
    try {
      const response = await fetchImpl(url, { credentials: "same-origin", signal, ...options });
      if (signal.aborted) return failed("钱包已关闭。");
      if (response.status === 404) {
        missing = true;
        publish(null);
        return failed("当前宿主没有 Token 钱包。");
      }
      if (!response.ok) return failed("暂时无法读写 Token 钱包。请稍后再试。");
      const next = readWallet(await response.json());
      if (signal.aborted) return failed("钱包已关闭。");
      if (!next) return failed("Token 钱包返回的数据无效。");
      missing = false;
      publish(next);
      return { ok: true, wallet };
    } catch {
      return failed("暂时无法连接 Token 钱包。请稍后再试。");
    }
  }

  async function poll() {
    await enqueue(() => request(WALLET + "?poll=1"));
    if (signal.aborted) return;
    const delay = typeof ms === "function" ? ms() : ms;
    timer = setTimeout(poll, missing ? MISSING_DELAY : Number.isFinite(delay) && delay > 0 ? delay : 3000);
  }

  function updateSettings(patch) {
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) return Promise.resolve(failed("Token 设置无效。"));
    const entries = Object.entries(patch);
    if (entries.some(([key, value]) => !SETTINGS_KEYS.includes(key)
        || (key === "multiplier" ? !validMultiplier(value) : typeof value !== "boolean"))) {
      return Promise.resolve(failed("Token 设置无效。"));
    }
    return enqueue(() => {
      if (!wallet || signal.aborted) return failed("Token 钱包暂不可用。");
      const changes = Object.fromEntries(entries.filter(([key, value]) => value !== wallet[key]));
      if (!Object.keys(changes).length) return { ok: true, wallet };
      return request(WALLET + "/settings", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(changes),
      });
    });
  }

  poll();
  return {
    updateSettings,
    stop() { controller.abort(); clearTimeout(timer); },
  };
}

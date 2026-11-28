import { readFileSync } from "node:fs";
import { join } from "node:path";
import { atomicWriteJson } from "./host-summary-store.js";
import { blueprintFailure, blueprintResponse, blueprintRoute } from "./host-blueprints.js";

const PATH = "/api/dsh-planet/wallet";
const EARNED_FIELDS = ["in", "out", "cacheRead", "cacheWrite", "total"];
const isRecord = (value) => !!value && typeof value === "object" && !Array.isArray(value);
const isTokenCount = (value) => Number.isSafeInteger(value) && value >= 0;
const isMultiplier = (value) => Number.isFinite(value) && value >= 0.001 && value <= 1000;
const isKey = (value) => typeof value === "string" && value.length <= 512 && value.length > 0
  && value.trim() === value && !/\p{Cc}/u.test(value);

function spendingLabel(value) {
  if (typeof value !== "string") return "";
  const text = value.replace(/\p{Cc}/gu, " ").trim();
  return Array.from(text).length <= 200 ? text : "";
}

function readWallet(file) {
  const saved = JSON.parse(readFileSync(file, "utf8"));
  if (!isMultiplier(saved?.multiplier) || typeof saved.infinite !== "boolean" || !isRecord(saved.receipts) || Object.keys(saved).length !== 3) {
    throw new Error("invalid wallet settings");
  }
  const receipts = new Map(Object.entries(saved.receipts));
  let spent = 0;
  for (const [key, receipt] of receipts) {
    if (!isKey(key) || !isRecord(receipt) || Object.keys(receipt).length !== 3 || !isTokenCount(receipt.amount) || receipt.amount === 0 || typeof receipt.refunded !== "boolean"
      || typeof receipt.what !== "string" || !receipt.what || receipt.what !== spendingLabel(receipt.what)) {
      throw new Error("invalid wallet receipt");
    }
    if (!receipt.refunded) spent += receipt.amount;
    if (!isTokenCount(spent)) throw new Error("wallet spending exceeds safe range");
  }
  return { multiplier: saved.multiplier, infinite: saved.infinite, receipts, spent };
}

function walletSnapshot(earned, { multiplier, infinite, spent }) {
  let balance = null;
  if (!infinite) {
    // Use the configured decimal multiplier without rounding an exact whole token down.
    const [whole, fraction = ""] = String(multiplier).split(".");
    const credited = Number(BigInt(whole + fraction) * BigInt(earned.total) / (10n ** BigInt(fraction.length)));
    if (!isTokenCount(credited)) return blueprintFailure("钱包额度超出可表示范围", "storage_error");
    balance = credited - spent;
  }
  return { earned, multiplier, infinite, spent, balance };
}

function walletResponse(result) {
  if (result.ok !== false) return blueprintResponse(result);
  const status = { storage_error: 500, insufficient_funds: 409, not_found: 404 }[result.code] ?? 400;
  return blueprintResponse(result, status);
}

export function createWalletHost({ storeDir, readEarned, warn }) {
  const file = join(storeDir, "wallet.json");
  let state = { multiplier: 1, infinite: false, receipts: new Map(), spent: 0 };
  let writes = Promise.resolve(), readable = true;
  try { state = readWallet(file); }
  catch (error) {
    if (error.code !== "ENOENT") {
      readable = false;
      warn?.("[dsh-planet] could not read wallet.json; wallet data is protected from overwrite");
    }
  }

  async function withEarned(task, options) {
    if (!readable) return blueprintFailure("无法读取钱包记录", "storage_error");
    let earned;
    try {
      const input = await readEarned(options);
      earned = Object.fromEntries(EARNED_FIELDS.map((field) => [field, input?.[field]]));
      if (!EARNED_FIELDS.every((field) => isTokenCount(earned[field]))) throw new Error("invalid earned token counts");
    } catch { return blueprintFailure("无法读取已获得的 Token", "storage_error"); }
    return task(earned);
  }

  const get = options => withEarned(earned => walletSnapshot(earned, state), options);

  function serialize(task) {
    const result = writes.then(() => withEarned(task));
    writes = result.catch(() => {});
    return result;
  }

  async function commit(earned, next) {
    const snapshot = walletSnapshot(earned, next);
    if (snapshot.ok === false) return snapshot;
    try {
      await atomicWriteJson(file, { multiplier: next.multiplier, infinite: next.infinite, receipts: Object.fromEntries(next.receipts) });
    } catch {
      warn?.("[dsh-planet] could not write wallet.json");
      return blueprintFailure("无法保存钱包记录", "storage_error");
    }
    state = next;
    return snapshot;
  }

  function settings({ multiplier, infinite } = {}) {
    if ((multiplier !== undefined && !isMultiplier(multiplier)) || (infinite !== undefined && typeof infinite !== "boolean")) {
      return Promise.resolve(blueprintFailure("倍率应在 0.001–1000 之间，无限设置应为布尔值"));
    }
    return serialize((earned) => {
      const next = { ...state, multiplier: multiplier ?? state.multiplier, infinite: infinite ?? state.infinite };
      return state.multiplier === next.multiplier && state.infinite === next.infinite
        ? walletSnapshot(earned, state) : commit(earned, next);
    });
  }

  function spend({ amount, what, key } = {}) {
    const label = spendingLabel(what);
    if (!isKey(key) || !isTokenCount(amount) || amount === 0 || !label) {
      return Promise.resolve(blueprintFailure("支出需要正整数金额、用途和有效的 key"));
    }
    return serialize((earned) => {
      const current = walletSnapshot(earned, state);
      if (current.ok === false || state.receipts.has(key)) return current;
      if (!state.infinite && current.balance < amount) return blueprintFailure("Token 余额不足", "insufficient_funds");
      const spent = state.spent + amount;
      if (!isTokenCount(spent)) return blueprintFailure("钱包支出超出可表示范围");
      const receipts = new Map(state.receipts).set(key, { amount, what: label, refunded: false });
      return commit(earned, { ...state, receipts, spent });
    });
  }

  function refund({ key } = {}) {
    if (!isKey(key)) return Promise.resolve(blueprintFailure("退款需要有效的 key"));
    return serialize((earned) => {
      const receipt = state.receipts.get(key);
      if (!receipt) return blueprintFailure("找不到这笔 Token 支出", "not_found");
      if (receipt.refunded) return walletSnapshot(earned, state);
      const receipts = new Map(state.receipts).set(key, { ...receipt, refunded: true });
      return commit(earned, { ...state, receipts, spent: state.spent - receipt.amount });
    });
  }

  const routes = [
    blueprintRoute(PATH, { async GET(url) { return walletResponse(await get({ poll: url.searchParams.get("poll") === "1" })); } }),
    blueprintRoute(`${PATH}/settings`, { async POST(body) { return walletResponse(await settings(body)); } }),
    blueprintRoute(`${PATH}/spend`, { async POST(body) { return walletResponse(await spend(body)); } }),
    blueprintRoute(`${PATH}/refund`, { async POST(body) { return walletResponse(await refund(body)); } }),
  ];
  return { routes, get, settings, spend, refund };
}

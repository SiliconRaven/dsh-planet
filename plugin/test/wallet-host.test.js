import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createWalletHost } from "../lib/host-wallet.js";

const path = "/api/dsh-planet/wallet";
const baseEarned = { in: 55, out: 45, cacheRead: 40, cacheWrite: 15, total: 100 };
const purchase = (amount, key) => ({ amount, what: "模型", key });

async function fixture(t) {
  const storeDir = await mkdtemp(join(tmpdir(), "planet-wallet-"));
  t.after(() => rm(storeDir, { recursive: true, force: true }));
  let earned = baseEarned, readFails = false;
  const readEarned = async () => {
    if (readFails) throw new Error("projection unavailable");
    return earned;
  };
  const start = () => createWalletHost({ storeDir, readEarned });
  return { wallet: start(), start, file: join(storeDir, "wallet.json"),
    setEarned(value) { earned = value; }, failEarned(value) { readFails = value; } };
}

async function call(wallet, action = "", body) {
  const endpoint = action ? `${path}/${action}` : path;
  const route = wallet.routes.find(({ path: candidate }) => candidate === endpoint);
  assert.ok(route, endpoint);
  const method = action ? "POST" : "GET";
  assert.deepEqual(route.methods, [method]);
  const request = new Request(`http://localhost${endpoint}`, { method,
    body: body === undefined || typeof body === "string" ? body : JSON.stringify(body) });
  const response = await route.fetch(request);
  return { status: response.status, data: await response.json() };
}

test("the wallet reads earned buckets, applies settings without losing spending, and tracks infinite-mode transactions", async (t) => {
  const { wallet, start, setEarned } = await fixture(t);
  assert.deepEqual(await call(wallet), { status: 200, data: { earned: baseEarned, multiplier: 1, infinite: false, spent: 0, balance: 100 } });
  const scaled = await call(wallet, "settings", { multiplier: 0.29 });
  assert.equal(scaled.status, 200);
  assert.deepEqual(scaled.data, { earned: baseEarned, multiplier: 0.29, infinite: false, spent: 0, balance: 29 });
  const spent = await call(wallet, "spend", purchase(29, "existing"));
  assert.equal(spent.status, 200);
  assert.equal(spent.data.balance, 0);
  assert.equal((await call(wallet, "settings", { multiplier: 0.001 })).data.balance, -29);
  assert.equal((await call(wallet, "settings", { infinite: true })).data.balance, null);
  const more = await call(wallet, "spend", purchase(160, "infinite-expense"));
  assert.deepEqual(more.data, { earned: baseEarned, multiplier: 0.001, infinite: true, spent: 189, balance: null });

  const restarted = start();
  assert.deepEqual((await call(restarted)).data, more.data);
  assert.equal((await call(restarted, "refund", { key: "existing" })).data.spent, 160);
  const finite = await call(restarted, "settings", { multiplier: 2, infinite: false });
  assert.deepEqual(finite.data, { earned: baseEarned, multiplier: 2, infinite: false, spent: 160, balance: 40 });
  const updatedEarned = { ...baseEarned, out: 55, total: 110 };
  setEarned(updatedEarned);
  assert.deepEqual((await call(restarted)).data, { ...finite.data, earned: updatedEarned, balance: 60 });
});

test("competing purchases cannot overdraw; duplicate spending and refund retries survive restart", async (t) => {
  const { wallet, start } = await fixture(t);
  const orders = [purchase(70, "__proto__"), purchase(60, "new-order")];
  const results = await Promise.all(orders.map((order) => call(wallet, "spend", order)));
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
  const winningIndex = results.findIndex(({ status }) => status === 200);
  const accepted = orders[winningIndex], refused = orders[1 - winningIndex];
  assert.equal(results[1 - winningIndex].data.code, "insufficient_funds");
  assert.equal((await call(wallet)).data.spent, accepted.amount);

  const restarted = start();
  const retries = await Promise.all([call(restarted, "spend", accepted), call(restarted, "spend", accepted)]);
  assert(retries.every(({ status, data }) => status === 200 && data.spent === accepted.amount));
  const refunds = await Promise.all([call(restarted, "refund", { key: accepted.key }), call(restarted, "refund", { key: accepted.key })]);
  assert(refunds.every(({ status, data }) => status === 200 && data.spent === 0 && data.balance === 100));
  const reopened = start();
  assert.equal((await call(reopened, "spend", accepted)).data.spent, 0);
  const retryAfterConflict = await call(reopened, "spend", refused);
  assert.equal(retryAfterConflict.status, 200);
  assert.equal(retryAfterConflict.data.spent, refused.amount);
});

test("wallet routes reject malformed settings and transactions", async (t) => {
  const { wallet } = await fixture(t);
  for (const input of [{ multiplier: 0 }, { multiplier: 1001 }, { multiplier: "2" }, { multiplier: null }, { infinite: 1 }, "{"]) {
    assert.equal((await call(wallet, "settings", input)).status, 400);
  }
  for (const input of [purchase(0, "order"), purchase(-1, "order"), purchase(1.5, "order"), purchase("20", "order"),
    purchase(5, "  "), { ...purchase(5, "order"), what: "\t\n" }, { ...purchase(5, "order"), what: 3 }]) {
    assert.equal((await call(wallet, "spend", input)).status, 400);
  }
  assert.equal((await call(wallet, "refund", {})).status, 400);
  assert.equal((await call(wallet, "refund", { key: "unseen" })).status, 404);
  assert.equal((await call(wallet)).data.spent, 0);
});

test("transient earned-read and storage errors leave a transaction available for retry", async (t) => {
  const { wallet, start, file, failEarned } = await fixture(t);
  const initial = await call(wallet, "spend", purchase(10, "paid"));
  assert.equal(initial.status, 200);
  const before = await readFile(file);
  failEarned(true);
  assert.equal((await call(wallet, "spend", purchase(30, "queued"))).status, 500);
  assert.deepEqual(await readFile(file), before);
  failEarned(false);

  const backup = `${file}.saved`;
  await rename(file, backup);
  await mkdir(file);
  const broken = await call(wallet, "spend", purchase(30, "queued"));
  assert.equal(broken.status, 500);
  assert.equal(broken.data.code, "storage_error");
  assert.deepEqual((await call(wallet)).data, initial.data);
  assert.deepEqual(await readFile(backup), before);
  await rmdir(file);
  await rename(backup, file);

  const retried = await call(wallet, "spend", purchase(30, "queued"));
  assert.deepEqual(retried.data, { ...initial.data, spent: 40, balance: 60 });
  assert.deepEqual((await call(start())).data, retried.data);
});

test("a damaged wallet refuses mutations and preserves the file", async (t) => {
  const { start, file } = await fixture(t);
  const original = "{\"multiplier\":1,\"infinite\":false,\"receipts\":{\"damaged\":{\"amount\":-20,\"what\":\"模型\",\"refunded\":false}}}";
  await writeFile(file, original, "utf8");
  const wallet = start();
  for (const [action, input] of [["", undefined], ["settings", { multiplier: 2 }], ["spend", purchase(15, "new")], ["refund", { key: "damaged" }]]) {
    const result = await call(wallet, action, input);
    assert.equal(result.status, 500);
    assert.equal(result.data.code, "storage_error");
  }
  assert.equal(await readFile(file, "utf8"), original);
});

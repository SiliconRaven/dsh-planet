import { test } from "node:test";
import assert from "node:assert/strict";
import { formatToken, parseTokenMultiplier, startWalletSync, WALLET_MULTIPLIER } from "../src/client/wallet.js";

const route = "/api/dsh-planet/wallet";
const settingsRoute = route + "/settings";
const earned = { in: 900, out: 100, cacheRead: 30, cacheWrite: 5, total: 1035 };
const starting = { earned, multiplier: 1, infinite: false, spent: 80, balance: 955 };
const settle = () => new Promise((resolve) => setImmediate(resolve));

function deferred() {
  let release;
  const promise = new Promise((resolve) => { release = resolve; });
  return { promise, release };
}

function fixture(t) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const calls = [], snapshots = [];
  let wallet = starting, nextGet, nextPost;
  const sync = startWalletSync({
    onState: (state) => snapshots.push(state),
    ms: 1000,
    async fetchImpl(url, init) {
      assert.equal(init.credentials, "same-origin");
      if (url === route + "?poll=1") {
        assert.equal(init.method ?? "GET", "GET");
        calls.push(["get"]);
        const reply = nextGet;
        nextGet = undefined;
        return reply ?? Response.json(wallet);
      }
      assert.equal(url, settingsRoute);
      assert.equal(init.method, "POST");
      assert.equal(init.headers["content-type"], "application/json");
      const patch = JSON.parse(init.body);
      calls.push(["post", patch]);
      if (nextPost) {
        const reply = nextPost;
        nextPost = undefined;
        return reply;
      }
      wallet = { ...wallet, ...patch };
      wallet.balance = wallet.infinite ? null : Math.floor(wallet.earned.total * wallet.multiplier) - wallet.spent;
      return Response.json(wallet);
    },
  });
  t.after(sync.stop);
  return {
    calls, snapshots, sync,
    setGet: (reply) => { nextGet = reply; },
    setPost: (reply) => { nextPost = reply; },
    async tick(ms = 1000) { t.mock.timers.tick(ms); await settle(); },
  };
}

test("Token values use Chinese compact units or grouped detail numbers, and multiplier boundaries are inclusive", () => {
  assert.equal(formatToken(1_234_567), "1,234,567");
  assert.equal(formatToken(-123_456, true), "-12.35万");
  assert.equal(formatToken(250_000_000, true), "2.5亿");
  assert.equal(formatToken(0), "0");
  assert.equal(formatToken(null), "—");
  assert.equal(parseTokenMultiplier("0.001"), WALLET_MULTIPLIER.min);
  assert.equal(parseTokenMultiplier("1000"), WALLET_MULTIPLIER.max);
  for (const text of ["", " ", "0.0009", "-1", "1000.00001", "Infinity", "1,000", "二", null]) {
    assert.equal(parseTokenMultiplier(text), null, String(text));
  }
});

test("the wallet deduplicates snapshots, preserves them on read failures, and hides and retries after 404", async (t) => {
  const app = fixture(t);
  await settle();
  assert.deepEqual(app.snapshots, [starting]);
  await app.tick();
  assert.deepEqual(app.snapshots, [starting], "a fresh equivalent JSON object does not republish");

  app.setGet(Response.json({ earned: {} }));
  await app.tick();
  app.setGet(Response.json({}, { status: 503 }));
  await app.tick();
  assert.deepEqual(app.snapshots, [starting]);

  app.setGet(Response.json({}, { status: 404 }));
  await app.tick();
  assert.deepEqual(app.snapshots, [starting, null]);
  const reads = app.calls.length;
  await app.tick(300_000 - 1);
  assert.equal(app.calls.length, reads);
  await app.tick(1);
  assert.deepEqual(app.snapshots, [starting, null, starting]);
});

test("POSTs contain only changes, and a delayed poll cannot overwrite successful settings", async (t) => {
  const app = fixture(t);
  await settle();
  const late = deferred();
  app.setGet(late.promise);
  await app.tick();
  const multiplier = app.sync.updateSettings({ multiplier: 0.001, infinite: false });
  const infinite = app.sync.updateSettings({ infinite: true });
  await settle();
  assert.deepEqual(app.calls, [["get"], ["get"]]);
  late.release(Response.json(starting));
  const low = await multiplier;
  const unlimited = await infinite;
  assert.deepEqual(app.calls, [
    ["get"], ["get"],
    ["post", { multiplier: 0.001 }],
    ["post", { infinite: true }],
  ]);
  assert.equal(low.ok, true);
  assert.equal(low.wallet.balance, -79, "a low multiplier can produce a negative balance");
  assert.equal(unlimited.ok, true);
  assert.deepEqual(app.snapshots.at(-1), { ...starting, multiplier: 0.001, infinite: true, balance: null });
  assert.equal((await app.sync.updateSettings({ infinite: true })).ok, true);
  assert.equal((await app.sync.updateSettings({ multiplier: 1001 })).ok, false);
  assert.equal((await app.sync.updateSettings({ infinite: 1 })).ok, false);
  assert.equal((await app.sync.updateSettings({ unsupported: true })).ok, false);
  assert.equal(app.calls.length, 4, "unchanged or invalid settings are never sent");
});

test("a failed settings request leaves the confirmed wallet intact and can be retried", async (t) => {
  const app = fixture(t);
  await settle();
  app.setPost(Response.json({}, { status: 503 }));
  const failure = await app.sync.updateSettings({ infinite: true });
  assert.equal(failure.ok, false);
  assert.match(failure.error, /Token 钱包/);
  assert.deepEqual(app.snapshots, [starting]);
  assert.equal((await app.sync.updateSettings({ infinite: true })).ok, true);
  assert.deepEqual(app.snapshots.at(-1), { ...starting, infinite: true, balance: null });
});

test("stopping aborts the read and suppresses a late response from an uncooperative fetch", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const late = deferred(), snapshots = [];
  let signal, calls = 0;
  const sync = startWalletSync({
    onState: (wallet) => snapshots.push(wallet),
    ms: 1000,
    fetchImpl: (_url, init) => { calls++; signal = init.signal; return late.promise; },
  });
  await settle();
  sync.stop();
  assert.equal(signal.aborted, true);
  late.release(Response.json(starting));
  await settle();
  t.mock.timers.tick(300_000);
  await settle();
  assert.deepEqual(snapshots, []);
  assert.equal(calls, 1);
});

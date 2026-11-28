// node --test test/summary-store.test.js — the Host's summary store, its route, settings and the
// model summarizer (lib/host-summary-store.js, lib/host-settings.js, lib/host-summarizer.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createSummariesHandler, LIVE_STALE_MS, loadSummarySettings, MAX_ITEMS, readLatest, readSummaries,
  resolveStoreDir, summaryRoutes, SUMMARIES_PATH, upsertSummary,
} from "../lib/host-summary-store.js";
import { mergeSummarySettings, SUMMARY_DEFAULTS, summaryRoute } from "../lib/host-settings.js";
import { clampSentence, detectLanguage, generateModelSummary, normalizeSummary } from "../lib/host-summarizer.js";

const tmp = () => {
  const dir = mkdtempSync(join(tmpdir(), "dshp-sum-"));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
};
const rec = (turn, kind, text, extra = {}) => ({ turn, kind, text, source: "rule", model: null, at: Date.now(), endSeq: null, ...extra });

test("upsert: one record per (turn, kind); a turn record clears live ones; rule never replaces model", async () => {
  const { dir, cleanup } = tmp();
  try {
    await upsertSummary(dir, "s1", rec(1, "live", "看 a.ts"));
    await upsertSummary(dir, "s1", rec(1, "live", "改 a.ts"));
    assert.deepEqual((await readSummaries(dir, "s1")).items.map((i) => i.text), ["改 a.ts"]);
    await upsertSummary(dir, "s1", rec(2, "live", "跑 npm test"));
    await upsertSummary(dir, "s1", rec(1, "turn", "改 a.ts"));
    assert.deepEqual((await readSummaries(dir, "s1")).items.map((i) => [i.turn, i.kind]), [[1, "turn"], [2, "live"]]);
    await upsertSummary(dir, "s1", rec(2, "turn", "改 a.ts，跑命令 1 次"));
    await upsertSummary(dir, "s1", rec(2, "turn", "修好了登录超时", { source: "model", model: "deepseek-account/deepseek-flash" }));
    await upsertSummary(dir, "s1", rec(2, "turn", "迟到的规则摘要"));
    const items = (await readSummaries(dir, "s1")).items;
    assert.deepEqual(items.map((i) => [i.turn, i.kind, i.source, i.text]), [[1, "turn", "rule", "改 a.ts"], [2, "turn", "model", "修好了登录超时"]]);
    const file = JSON.parse(readFileSync(join(dir, "summaries", "s1.json"), "utf8"));
    assert.equal(file.v, 1);
    assert.equal(file.sessionId, "s1");
    assert.equal(await upsertSummary(dir, "../evil", rec(1, "turn", "x")), false, "ids that are not file names are refused");
  } finally { cleanup(); }
});

test("upsert keeps at most 200 records; concurrent writes do not lose any", async () => {
  const { dir, cleanup } = tmp();
  try {
    await Promise.all(Array.from({ length: MAX_ITEMS + 20 }, (_, i) => upsertSummary(dir, "s2", rec(i + 1, "turn", `第 ${i + 1} 轮`))));
    const { items } = await readSummaries(dir, "s2");
    assert.equal(items.length, MAX_ITEMS);
    assert.equal(items[0].turn, 21);
    assert.equal(items.at(-1).turn, MAX_ITEMS + 20);
  } finally { cleanup(); }
});

test("readLatest: highest turn, live while fresh, stale live skipped, unknown ids left out", async () => {
  const { dir, cleanup } = tmp();
  try {
    const now = Date.now();
    await upsertSummary(dir, "a", rec(3, "turn", "改 app.ts 等 3 个文件", { at: now - 5000 }));
    await upsertSummary(dir, "a", rec(4, "live", "跑 npm test", { at: now - 1000 }));
    await upsertSummary(dir, "b", rec(7, "turn", "修好了登录超时", { source: "model", model: "x/y", at: now - 9000 }));
    await upsertSummary(dir, "c", rec(2, "turn", "看文件 2 次", { at: now - LIVE_STALE_MS * 3 }));
    await upsertSummary(dir, "c", rec(3, "live", "跑 npm run dev", { at: now - LIVE_STALE_MS - 1 }));
    const { items } = await readLatest(dir, ["a", "b", "c", "nobody", "../x"], now);
    assert.deepEqual(items.a, { text: "跑 npm test", turn: 4, kind: "live", source: "rule", at: now - 1000 });
    assert.deepEqual(items.b, { text: "修好了登录超时", turn: 7, kind: "turn", source: "model", at: now - 9000 });
    assert.equal(items.c.text, "看文件 2 次", "a live record that never got its turn end goes stale");
    assert.deepEqual(Object.keys(items).sort(), ["a", "b", "c"]);
    // a later write is seen (the mtime cache is dropped)
    await upsertSummary(dir, "a", rec(4, "turn", "跑 npm test", { source: "model", model: "x/y", at: now }));
    assert.equal((await readLatest(dir, ["a"], now)).items.a.kind, "turn");
  } finally { cleanup(); }
});

test("route: GET /api/dsh-planet/summaries?ids= through the same handler style as the pack routes", async () => {
  const { dir, cleanup } = tmp();
  try {
    await upsertSummary(dir, "s1", rec(1, "turn", "改 app.ts"));
    const [route] = summaryRoutes(dir);
    assert.deepEqual({ ...route, fetch: typeof route.fetch }, { path: SUMMARIES_PATH, methods: ["GET"], requestBody: "buffered", fetch: "function" });
    const res = await route.fetch(new Request(`http://localhost${SUMMARIES_PATH}?ids=${encodeURIComponent("s1,s2, ,s3")}`));
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /application\/json/);
    assert.equal(res.headers.get("cache-control"), "no-store");
    const body = await res.json();
    assert.deepEqual(Object.keys(body.items), ["s1"]);
    assert.equal(body.items.s1.text, "改 app.ts");
    assert.deepEqual(await (await route.fetch(new Request(`http://localhost${SUMMARIES_PATH}`))).json(), { items: {} });
    const handle = createSummariesHandler(dir);
    assert.equal((await handle(new Request(`http://localhost${SUMMARIES_PATH}`, { method: "POST", body: "{}" }))).status, 405);
  } finally { cleanup(); }
});

test("store directory", () => {
  assert.equal(resolveStoreDir({ storeDir: " D:/data/planet " }, "win32", {}), "D:/data/planet");
  assert.equal(resolveStoreDir({ storeDir: "C:\\Users\\mu\\.dsh\\dsh-planet" }, "linux", {}, () => null), "/mnt/c/Users/mu/.dsh/dsh-planet");
  assert.equal(resolveStoreDir({}, "linux", {}, () => "/mnt/c/Users/mu"), "/mnt/c/Users/mu/.dsh/dsh-planet");
  assert.equal(resolveStoreDir(undefined, "linux", { DSH_HOME: "/home/mu/.dsh" }, () => null), "/home/mu/.dsh/dsh-planet");
  assert.match(resolveStoreDir(undefined, "win32", {}), /[\\/]\.dsh[\\/]dsh-planet$/);
});

test("settings: defaults in one place, overridden by config then by settings.json", async () => {
  assert.deepEqual(SUMMARY_DEFAULTS, {
    mode: "rule", provider: "", model: "deepseek-flash", liveModelEverySteps: 0, maxChars: 30, language: "auto",
    includeSubagents: false, timeoutMs: 15000,
  });
  assert.deepEqual(mergeSummarySettings(SUMMARY_DEFAULTS, { mode: "nope", maxChars: 500, liveModelEverySteps: -3, language: "fr", provider: " p " }),
    { ...SUMMARY_DEFAULTS, maxChars: 80, liveModelEverySteps: 0, provider: "p" });
  const { dir, cleanup } = tmp();
  try {
    assert.deepEqual(await loadSummarySettings(dir), SUMMARY_DEFAULTS);
    const other = join(dir, "other");
    assert.equal((await loadSummarySettings(other, { maxChars: 20 })).maxChars, 20);
    const third = join(dir, "third");
    mkdirSync(third);
    writeFileSync(join(third, "settings.json"), JSON.stringify({ summary: { mode: "rule", maxChars: 24 } }));
    const s = await loadSummarySettings(third, { maxChars: 20, includeSubagents: true });
    assert.deepEqual([s.mode, s.maxChars, s.includeSubagents], ["rule", 24, true]);
  } finally { cleanup(); }
});

test("summary route: the session's DeepSeek provider with deepseek-flash", () => {
  const d = SUMMARY_DEFAULTS;
  assert.deepEqual(summaryRoute(d, { provider: "deepseek-official", model: "deepseek-pro" }), { provider: "deepseek-official", model: "deepseek-flash" });
  assert.deepEqual(summaryRoute(d, { provider: "deepseek-account", model: "deepseek-pro" }), { provider: "deepseek-account", model: "deepseek-flash" });
  assert.deepEqual(summaryRoute(d, { provider: "openrouter", model: "gpt-x" }), { provider: "deepseek-account", model: "deepseek-flash" });
  assert.deepEqual(summaryRoute(d, null), { provider: "deepseek-account", model: "deepseek-flash" });
  // "" + "" follows the session entirely (agent-pulse's rule)
  assert.deepEqual(summaryRoute({ provider: "", model: "" }, { provider: "openrouter", model: "gpt-x" }), { provider: "openrouter", model: "gpt-x" });
  assert.deepEqual(summaryRoute({ provider: "p", model: "m" }, { provider: "deepseek-official" }), { provider: "p", model: "m" });
});

test("summarizer: language, normalization, clamping", () => {
  assert.equal(detectLanguage("修一下登录"), "zh");
  assert.equal(detectLanguage("fix the login"), "en");
  assert.equal(detectLanguage("fix", "zh"), "zh");
  assert.equal(normalizeSummary("「**修好了**登录超时」\n", 30), "修好了登录超时");
  assert.equal(clampSentence("改好了登录超时，测试全部通过，顺手更新了文档和示例代码", 20), "改好了登录超时，测试全部通过…");
  assert.equal(clampSentence("abcdefghijklmnopqrstuvwxyz", 10), "abcdefghi…");
});

test("summarizer: one llm.stream call, lightest effort, framed JSON, clamped text", async () => {
  const calls = [];
  const llm = {
    async resolveModelInfo() { return { reasoning: { efforts: [{ id: "high" }, { id: "low" }] } }; },
    stream(o) {
      calls.push(o);
      return (async function* () {
        yield { type: "reasoning-delta", text: "…" };
        yield { type: "text-delta", text: "“修好了登录超时，" };
        yield { type: "text-delta", text: "测试全过”" };
        yield { type: "finish", reason: { kind: "stop" } };
      })();
    },
  };
  const text = await generateModelSummary({
    llm, provider: "deepseek-account", model: "deepseek-flash", sessionId: "s1", maxChars: 30,
    framedData: { turn: 2, userPrompt: "修一下登录超时", tools: { edit: 1 }, targets: ["app.ts"], assistantText: "done" },
  });
  assert.equal(text, "修好了登录超时，测试全过");
  assert.equal(calls.length, 1);
  const o = calls[0];
  assert.deepEqual([o.provider, o.model, o.reasoningEffort, o.sessionId, o.purpose, o.maxTokens], ["deepseek-account", "deepseek-flash", "low", "s1", "dsh-planet-summary", 600]);
  assert.match(o.system, /不超过24字/);
  assert.equal(o.messages[0].source.kind, "dsh-planet");
  assert.equal(JSON.parse(o.messages[0].content[0].text).userPrompt, "修一下登录超时");
  const bad = { stream: () => (async function* () { yield { type: "finish", reason: { kind: "length" } }; })() };
  await assert.rejects(generateModelSummary({ llm: bad, provider: "p", model: "m", sessionId: "s", framedData: {} }), /finished with length/);
});

// node --test test/host-index.test.js — the Host entry (lib/index.js) on a fake ctx: what it injects and
// registers, its routes answering through their fetch handlers, and the summary pipeline driven by
// session events (rule records, then a model record once `llm` is there; none for sub-agents).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as host from "../lib/index.js";

function fakeCtx({ subagents = [] } = {}) {
  const rec = { projections: [], routes: [], unregistered: [], injects: [], listeners: {}, effects: [], disposers: [], warnings: [] };
  const ctx = {
    rec,
    provide(name, value) { ctx[name] = value; },
    sessionProjections: { register(def) { rec.projections.push(def); return () => {}; } },
    connection: {
      fetch: {
        register(route) {
          rec.routes.push(route);
          return () => rec.unregistered.push(route.path);
        },
      },
    },
    sessions: { get: (id) => ({ id, header: subagents.includes(id) ? { parentSession: "root" } : {} }) },
    inject(names, cb) { rec.injects.push({ names, cb }); },
    on(name, fn) { (rec.listeners[name] ??= []).push(fn); return () => {}; },
    effect(fn, label) { rec.effects.push(label); const d = fn(); if (typeof d === "function") rec.disposers.push(d); },
    logger: { warn: (m) => rec.warnings.push(m) },
  };
  return ctx;
}

const fire = (ctx, id, event) => Promise.all((ctx.rec.listeners["session/event"] ?? []).map((fn) => fn({ id }, event)));
const routeOf = (ctx, path) => ctx.rec.routes.find((r) => r.path === path);
async function summaries(ctx, ids) {
  const res = await routeOf(ctx, "/api/dsh-planet/summaries").fetch(new Request(`http://localhost/api/dsh-planet/summaries?ids=${ids.join(",")}`));
  assert.equal(res.status, 200);
  return (await res.json()).items;
}
async function until(fn, ms = 3000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 20));
  }
}

const turn = (seq, n, endKind = "completed") => [
  { seq, type: "turn/start", data: { turn: n } },
  { seq: seq + 1, type: "user/message", data: { content: [{ type: "text", text: "把登录超时修一下" }], source: { kind: "user" } } },
  { seq: seq + 2, type: "request/header", data: { header: { config: { provider: "deepseek-official", model: "deepseek-pro" } } } },
  { seq: seq + 3, type: "tool/call", data: { turn: n, callId: `a${n}`, name: "str_replace_editor", arguments: { path: "C:/p/src/app.ts" } } },
  { seq: seq + 4, type: "tool/call", data: { turn: n, callId: `b${n}`, name: "edit", arguments: { file_path: "C:/p/src/ui.ts" } } },
  { seq: seq + 5, type: "tool/call", data: { turn: n, callId: `c${n}`, name: "bash", arguments: { command: "npm test" } } },
  { seq: seq + 6, type: "assistant/message", data: { message: { content: [{ type: "text", text: "改好了" }] } } },
  { seq: seq + 7, type: "turn/end", data: { turn: n, reason: { kind: endKind } } },
];

test("loads on a fake ctx: injects, the dshPlanet projection, exact-path routes, disposal", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dshp-host-"));
  try {
    assert.equal(host.name, "dsh-planet");
    assert.deepEqual(host.inject, ["connection", "sessions", "sessionProjections"]);
    const ctx = fakeCtx();
    host.apply(ctx, { storeDir: dir });
    const { rec } = ctx;
    assert.deepEqual(rec.projections.map((d) => d.key), ["dshPlanet", "dshPlanetWallet"]);
    const def = rec.projections[0];
    assert.equal(typeof def.apply, "function");
    assert.equal(typeof def.wire.view, "function");
    // (["commands"]: /planet, with 「让 AI 改」 again since 2026-11-28, lib/index.js PLANET_COMMAND)
    assert.deepEqual(rec.injects.map((i) => i.names), [["llm"], ["tools"], ["commands"], ["sessionPersistence"]]);
    rec.injects.find(i => i.names.includes("sessionPersistence")).cb(ctx);
    assert.deepEqual(Object.keys(rec.listeners), ["session/event"]);
    assert.deepEqual(rec.routes.map((r) => r.path).sort(), [
      "/api/dsh-planet/assets", "/api/dsh-planet/assets/ai", "/api/dsh-planet/assets/delete", "/api/dsh-planet/assets/file", "/api/dsh-planet/assets/import",
      "/api/dsh-planet/assets/rename", "/api/dsh-planet/assets/tags",
      "/api/dsh-planet/blueprints", "/api/dsh-planet/blueprints/mark-bad", "/api/dsh-planet/blueprints/restore",
      "/api/dsh-planet/blueprints/undo", "/api/dsh-planet/blueprints/validate",
      "/api/dsh-planet/bundle", "/api/dsh-planet/bundle/import", "/api/dsh-planet/catalog",
      "/api/dsh-planet/drafts", "/api/dsh-planet/drafts/commit", "/api/dsh-planet/drafts/created-assets", "/api/dsh-planet/drafts/discard", "/api/dsh-planet/history-totals",
      "/api/dsh-planet/host",
      "/api/dsh-planet/mods", "/api/dsh-planet/mods/feed",
      "/api/dsh-planet/packs", "/api/dsh-planet/packs/file",
      "/api/dsh-planet/presets", "/api/dsh-planet/presets/apply", "/api/dsh-planet/presets/delete",
      "/api/dsh-planet/probe/command", "/api/dsh-planet/probe/report",
      "/api/dsh-planet/project-size", "/api/dsh-planet/summaries", "/api/dsh-planet/summaries/settings",
      "/api/dsh-planet/wallet", "/api/dsh-planet/wallet/refund", "/api/dsh-planet/wallet/settings", "/api/dsh-planet/wallet/spend",
    ]);
    for (const r of rec.routes) {
      assert.ok(!/[?*:]/.test(r.path), `${r.path} is an exact path`);
      assert.equal(r.requestBody, r.path === "/api/dsh-planet/bundle/import" ? "streaming" : "buffered");
      assert.ok(Array.isArray(r.methods) && r.methods.length > 0);
      assert.equal(typeof r.fetch, "function");
    }
    assert.deepEqual(await summaries(ctx, ["nobody"]), {});
    assert.equal(ctx.dshPlanet.version, "1");
    const from = "integration-test";
    assert.equal(ctx.dshPlanet.notify({ from, text: "ready" }), true);
    const feed = routeOf(ctx, "/api/dsh-planet/mods/feed");
    assert.equal((await feed.fetch(new Request("http://localhost" + feed.path)).json()).items[0].from, from);
    const mods = routeOf(ctx, "/api/dsh-planet/mods");
    assert.deepEqual(mods.methods, ["GET", "PUT"]);
    assert.deepEqual(rec.effects, ["dsh-planet: summaries", "dsh-planet: expire mod content", "dsh-planet: routes", "dsh-planet: wallet routes", "dsh-planet: history totals routes"]);
    for (const d of rec.disposers) d();
    assert.equal(rec.unregistered.length, rec.routes.length, "every route is unregistered on dispose");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("summaries: rule records without llm, a model record once llm is there, none for sub-agents", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dshp-host-"));
  const ctx = fakeCtx({ subagents: ["sub1"] });
  try {
    // (model summaries are off by default; the player turned them on)
    host.apply(ctx, { storeDir: dir, summary: { mode: "model" } });

    // a live rule record while the turn runs
    for (const e of turn(1, 1).slice(0, 4)) await fire(ctx, "s1", e);
    let s1 = (await summaries(ctx, ["s1"])).s1;
    assert.deepEqual([s1.text, s1.turn, s1.kind, s1.source], ["改 app.ts", 1, "live", "rule"]);
    assert.equal(typeof s1.at, "number");
    // live records are throttled to one per second: the next calls within it do not overwrite it
    for (const e of turn(1, 1).slice(4, 6)) await fire(ctx, "s1", e);
    assert.equal((await summaries(ctx, ["s1"])).s1.text, "改 app.ts");
    for (const e of turn(1, 1).slice(6)) await fire(ctx, "s1", e);
    s1 = (await summaries(ctx, ["s1"])).s1;
    assert.deepEqual([s1.text, s1.turn, s1.kind, s1.source], ["改 app.ts 等 2 个文件，跑命令 1 次", 1, "turn", "rule"]);

    // the llm service arrives
    const calls = [];
    const llm = {
      stream(o) {
        calls.push(o);
        return (async function* () {
          yield { type: "text-delta", text: "修好了登录超时，测试通过" };
          yield { type: "finish", reason: { kind: "stop" } };
        })();
      },
    };
    let disposeLlm;
    ctx.rec.injects[0].cb({ llm, on: (name, fn) => { if (name === "dispose") disposeLlm = fn; } });

    for (const e of turn(20, 2)) await fire(ctx, "s1", e);
    s1 = await until(async () => { const it = (await summaries(ctx, ["s1"])).s1; return it?.source === "model" && it; });
    assert.deepEqual([s1.text, s1.turn, s1.kind], ["修好了登录超时，测试通过", 2, "turn"]);
    assert.equal(calls.length, 1);
    assert.deepEqual([calls[0].provider, calls[0].model, calls[0].purpose, calls[0].sessionId],
      ["deepseek-official", "deepseek-flash", "dsh-planet-summary", "s1"], "the session's DeepSeek provider, deepseek-flash");
    const framed = JSON.parse(calls[0].messages[0].content[0].text);
    assert.deepEqual([framed.turn, framed.status, framed.userPrompt], [2, "completed", "把登录超时修一下"]);

    // a sub-agent: rule summary only
    for (const e of turn(40, 1, "error")) await fire(ctx, "sub1", e);
    await new Promise((r) => setTimeout(r, 50));
    const sub = (await summaries(ctx, ["sub1"])).sub1;
    assert.deepEqual([sub.text, sub.source], ["出错：改 app.ts 等 2 个文件，跑命令 1 次", "rule"]);
    assert.equal(calls.length, 1, "no model call for a sub-agent");

    // llm goes away: back to rules
    disposeLlm();
    for (const e of turn(60, 3)) await fire(ctx, "s1", e);
    await new Promise((r) => setTimeout(r, 50));
    s1 = (await summaries(ctx, ["s1"])).s1;
    assert.deepEqual([s1.turn, s1.source], [3, "rule"]);
    assert.equal(calls.length, 1);
    assert.deepEqual(ctx.rec.warnings, [], "nothing went wrong");
  } finally {
    for (const d of ctx.rec.disposers) d();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("agent-imported geometry can be placed, read by the client, restored and marked bad", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dshp-asset-flow-"));
  const ctx = fakeCtx();
  try {
    host.apply(ctx, { storeDir: dir });
    const tools = new Map();
    ctx.rec.injects.find(i => i.names.includes("tools")).cb({ tools: { register(d) { tools.set(d.name, d); } } });
    const exec = { agent: { session: { id: "artist" } } };
    const call = (name, args) => tools.get(name).execute(args, exec);
    const request = async (path, method = "GET", body) => {
      const route = routeOf(ctx, "/api/dsh-planet/" + path);
      const response = await route.fetch(new Request("http://localhost" + route.path, {
        method, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }));
      assert.equal(response.status, 200);
      return response.json();
    };

    const path = join(dir, "lamp.json");
    writeFileSync(path, JSON.stringify({ parts: [{ shape: "box", size: [5, 9, 2], mat: "glow" }] }));
    const imported = await call("planet_asset_import", { path, name: "路灯" });
    assert(imported.ok);
    assert.equal(imported.asset.by, "agent:artist");
    assert.deepEqual((await request("assets")).assets[0].size, [5, 9, 2]);
    const key = "ws:harbor";
    const basic = await call("planet_island_apply", { key, blueprint: { v: 1, plan: { density: .8 } } });
    assert(basic.ok);
    assert.equal((await request("blueprints")).islands[key], undefined);
    const first = await request("drafts/commit", "POST", { key });
    assert(first.ok);
    const placement = { asset: imported.asset.id, x: .06, z: 0, yaw: 0, scale: 1 };
    await request("assets/ai", "POST", { id: imported.asset.id, ai: false });
    const denied = await call("planet_draft_place", { key, placement, note: "摆一盏路灯" });
    assert.equal(denied.ok, false);
    assert.match(denied.errors.join(" "), /玩家没允许 AI 用这个模型/);
    assert.equal((await request("drafts")).drafts[key], undefined);
    for (const restricted of [
      { landmark: ` ${imported.asset.id} ` },
      { replace: { houses: imported.asset.id } },
      { replace: { fillers: { bakery: imported.asset.id } } },
    ]) {
      const rejected = await call("planet_island_apply", { key, blueprint: { v: 2, ...restricted } });
      assert.equal(rejected.ok, false);
      assert.match(rejected.errors.join(" "), /玩家没允许 AI 用这个模型/);
    }
    const personal = await request("blueprints", "PUT", { key: "ws:private", blueprint: { v: 2, placements: [placement] } });
    assert(personal.ok);
    assert.equal((await request("blueprints")).islands["ws:private"].current.placements[0].asset, imported.asset.id);
    await request("assets/ai", "POST", { id: imported.asset.id, ai: true });
    assert((await call("planet_draft_place", { key, placement, note: "摆一盏路灯" })).ok);
    assert.equal((await request("blueprints")).islands[key].rev, first.rev);
    const placed = await request("drafts/commit", "POST", { key });
    assert(placed.ok);
    const island = (await request("blueprints")).islands[key];
    assert.equal(island.current.placements[0].asset, imported.asset.id);
    assert.equal(island.by, "agent:artist");
    const rollback = await request("blueprints/mark-bad", "POST", { key, rev: placed.rev });
    assert(rollback.ok && rollback.rev > placed.rev);
    assert.equal((await call("planet_island_get", { key })).current.plan.density, .8);
    assert((await call("planet_island_restore", { key, rev: first.rev })).ok);
    assert.equal((await request("drafts")).drafts[key].steps[0].note, `撤回到第 ${first.rev} 版`);
    assert.equal((await request("blueprints")).rev, rollback.rev);
  } finally {
    for (const dispose of ctx.rec.disposers) dispose();
    rmSync(dir, { recursive: true, force: true });
  }
});

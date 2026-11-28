// The client's island customization (blueprintSync.js, bpEdit.js, blueprintWorld.js) against the real
// Host (lib/index.js routes and agent tools) on a fake ctx: the AI's steps come in as a draft the
// planet previews, the player takes it (kept as a preset), edits the plan, saves and applies presets,
// and turns a model off for the AI.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as host from "../lib/index.js";
import { startBlueprintSync } from "../src/client/blueprintSync.js";
import { applyPreset, builtinPresets, commitDraft, editBlueprint, importBundle, pruneLocalEdits, resetPlan, savePreset, setAssetAi, withLocalEdits } from "../src/client/bpEdit.js";
import { floatingDraftIslands, withBlueprints } from "../src/client/blueprintWorld.js";
import { startWalletSync } from "../src/client/wallet.js";

function fakeCtx() {
  const rec = { routes: [], injects: [], disposers: [] };
  const ctx = {
    rec,
    provide(name, value) { ctx[name] = value; },
    sessionProjections: { register() { return () => {}; } },
    connection: { fetch: { register(route) { rec.routes.push(route); return () => {}; } } },
    sessions: { get: (id) => ({ id, header: {} }) },
    inject(names, cb) { rec.injects.push({ names, cb }); },
    on() { return () => {}; },
    effect(fn) { const d = fn(); if (typeof d === "function") rec.disposers.push(d); },
    logger: { warn() {} },
  };
  return ctx;
}
const until = async (fn, ms = 4000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 25));
  }
};

test("client ↔ host: AI draft step by step, previewed, taken (and kept as a preset); the player's plan, presets, AI switch", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dshp-client-host-"));
  const ctx = fakeCtx();
  const realFetch = globalThis.fetch;
  let stop = null;
  try {
    host.apply(ctx, { storeDir: dir });
    const tools = new Map();
    ctx.rec.injects.find((i) => i.names.includes("tools")).cb({ tools: { register(d) { tools.set(d.name, d); } } });
    const ai = (name, args) => tools.get(name).execute(args, { agent: { session: { id: "builder" } } });
    // the client's fetch goes to the Host's route handlers
    const fetchImpl = async (input, init = {}) => {
      const url = new URL(String(input), "http://localhost");
      const route = ctx.rec.routes.find((r) => r.path === url.pathname);
      if (!route) return new Response(JSON.stringify({ error: "not found" }), { status: 404 });
      return route.fetch(new Request(url, { method: init.method ?? "GET", ...(init.body ? { body: init.body, headers: init.headers } : {}) }));
    };
    globalThis.fetch = fetchImpl;

    const key = "ws:harbor";
    const island = { id: key, title: "港口", kind: "workspace", workspaceId: "harbor", residents: 6, growth: { level: 4, size: 1.4, houses: [{ floors: 2 }] },
      style: { biome: "meadow", houseStyle: "cottage", terrain: "plain", palette: 0, extras: [], preset: null, custom: false } };
    const world = { islands: [island], people: [] };
    const rt = { bpLocal: {}, blueprints: null, emit() {}, log() {}, fail() {}, setIslandStyle() {} };
    stop = startBlueprintSync({
      fetchImpl, ms: 40, world: () => world,
      onState: (s) => { rt.blueprints = s; rt.bpLocal = pruneLocalEdits(rt.bpLocal, s); },
    });
    rt.blueprintPoke = stop.poke;
    const shown = () => withBlueprints(world, withLocalEdits(rt.blueprints, rt.bpLocal)).islands[0];
    await until(() => rt.blueprints?.status === "ok" && rt.blueprints.catalogAt && rt.blueprints.drafts);

    // the AI, step by step: the planet sees a draft, as a preview, with every step
    const lampPath = join(dir, "lamp.json");
    writeFileSync(lampPath, JSON.stringify({ parts: [{ shape: "box", size: [6, 20, 6], color: "#c87cff", mat: "glow" }] }));
    const lamp = await ai("planet_asset_import", { path: lampPath, name: "紫色灯箱" });
    assert.ok(lamp.ok, JSON.stringify(lamp));
    assert.ok((await ai("planet_island_apply", { key, blueprint: { v: 2, style: { houseStyle: "cyberpunk" }, plan: { kind: "grid" } }, note: "定风格和街网" })).ok);
    await until(() => rt.blueprints.drafts?.[key]);
    let isl = shown();
    assert.equal(isl.blueprint.preview, true);
    assert.equal(isl.style.houseStyle, "cyberpunk", "the preview's style on the planet");
    assert.equal(rt.blueprints.blueprints[key], undefined, "nothing saved yet");
    assert.ok((await ai("planet_draft_place", { key, placement: { asset: lamp.asset.id, x: 0.05, z: 0, yaw: 0, scale: 2 }, note: "广场边一盏灯" })).ok);
    await until(() => rt.blueprints.drafts?.[key]?.stepCount === 2);
    const draftMap = await ai("planet_island_map", { key, draft: true });
    assert.match(draftMap.text, /草稿第 2 步/);
    assert.match(draftMap.text, /0\.070/);
    assert.match(draftMap.text, /紫色灯箱/);
    assert.doesNotMatch((await ai("planet_island_map", { key })).text, /紫色灯箱/);
    isl = shown();
    assert.equal(isl.blueprint.rev, -2);
    assert.equal(isl.blueprint.current.placements.length, 1);

    // the player takes it: a new version, and a preset of it
    const r = await commitDraft(rt, isl, { autoPreset: true });
    assert.ok(r.ok && Number.isSafeInteger(r.rev), JSON.stringify(r));
    assert.equal(r.preset, true, r.presetError);
    await until(() => !rt.blueprints.drafts?.[key] && rt.blueprints.blueprints[key]?.rev === r.rev && rt.blueprints.presets?.length === 1);
    assert.equal(rt.blueprints.outcomes[key].outcome, "committed");
    assert.equal(shown().blueprint.preview, false);
    assert.equal(rt.blueprints.presets[0].blueprint.placements.length, 1, "auto-saved preset keeps placements");
    assert.equal(rt.blueprints.presets[0].blueprint.placements[0].asset, lamp.asset.id);
    assert.deepEqual(rt.blueprints.presets[0].madeFor, { key, r: 0.28 });
    assert.equal(rt.blueprints.presets[0].blueprint.style.houseStyle, "cyberpunk");

    // the player's own plan edit: shown at once, saved a moment later as a version
    editBlueprint(rt, key, (b) => { b.plan = { ...b.plan, plaza: "big" }; return b; }, "大广场");
    assert.equal(shown().blueprint.current.plan.plaza, "big", "at once");
    await until(() => rt.blueprints.blueprints[key]?.current?.plan?.plaza === "big" && !Object.keys(rt.bpLocal).length);
    assert.equal(rt.blueprints.blueprints[key].current.placements.length, 1, "the placement stays");
    resetPlan(rt, key);
    await until(() => rt.blueprints.blueprints[key]?.current && !rt.blueprints.blueprints[key].current.plan && !Object.keys(rt.bpLocal).length);

    // a preset of the player's own without placements clears island placements wholesale
    const saved = await savePreset(rt, { name: "霓虹港", icon: "neon-city", blueprint: { v: 2, style: { houseStyle: "cyberpunk" }, coast: "seawall" } });
    assert.ok(saved.ok);
    await until(() => rt.blueprints.presets?.some((p) => p.name === "霓虹港"));
    const preset = rt.blueprints.presets.find((p) => p.name === "霓虹港");
    assert.equal(preset.icon, "neon-city");
    await applyPreset(rt, preset, island);
    await until(() => rt.blueprints.blueprints[key]?.current?.coast === "seawall");
    assert.equal(rt.blueprints.blueprints[key].current.placements, undefined, "preset without placements clears previous placements");

    // the model switched off for the AI: the AI may not place it any more
    await setAssetAi(rt, lamp.asset.id, false);
    await until(() => rt.blueprints.assets.find((a) => a.id === lamp.asset.id)?.ai === false);
    const denied = await ai("planet_draft_place", { key, placement: { asset: lamp.asset.id, x: -0.05, z: 0, yaw: 0, scale: 1 }, note: "再来一盏" });
    assert.equal(denied.ok, false);

    // sharing: the Host's bundle of a preset (its models along), imported through the client
    const res = await fetchImpl(`/api/dsh-planet/bundle?presets=${preset.id}&assets=${lamp.asset.id}`);
    assert.equal(res.status, 200);
    const text = await res.text();
    const bundle = JSON.parse(text);
    assert.equal(bundle.format, "dsh-planet-bundle");
    assert.equal(bundle.presets.length, 1);
    const imported = await importBundle(rt, { text: async () => text });
    assert.ok(imported.ok, JSON.stringify(imported));
    await until(() => rt.blueprints.presets?.some((p) => p.name !== "霓虹港" && p.name.startsWith("霓虹港")));
    assert.ok(rt.blueprints.assets.some((a) => a.id === lamp.asset.id), "the same model is not stored twice");
    await assert.rejects(() => importBundle(rt, { text: async () => "{ nope" }), /不是星球的分享文件/);
  } finally {
    stop?.();
    globalThis.fetch = realFetch;
    for (const d of ctx.rec.disposers) d();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("client ↔ host: wallet counts original usage from live and archived sessions and persists transactions", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dshp-wallet-flow-"));
  const live = { id: "parent" };
  const sample = (inputTokens, outputTokens, cacheReadTokens = 0, cacheWriteTokens = 0) =>
    ({ inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens });
  const event = (seq, type, usage) => ({ seq, type, data: {
    turn: 1, step: 1,
    ...(type === "assistant/attempt" ? { stream: [{type:"chunk", chunk:{type:"usage",usage}}] } : {usage}),
    get message() { throw new Error("wallet accessed message content"); },
  } });
  const history = [
    event(0, "assistant/attempt", sample(100, 10, 4, 1)),
    event(1, "assistant/message", sample(120, 12, 5, 2)), // replaces the prior sample
    event(2, "llm/retry-started"),
    event(3, "assistant/attempt", sample(9, 1)), // a separate billed attempt
  ];
  const closed = { id:"archived-fork", revision:"one", events:[
    ...history.slice(0,2), event(2, "assistant/message", sample(7,3,4,1)),
  ] };
  let opened = 0, released = 0, listings = 0;
  function mount() {
    const ctx = fakeCtx(), defs = new Map();
    ctx.sessions = { list: () => [live], get: id => id===live.id ? live : undefined };
    ctx.sessionProjections = {
      register(d) { defs.set(d.key,d); },
      stateOf(s,key) { assert.equal(s,live); const d=defs.get(key); return history.reduce(d.apply,d.init(null,0)); },
    };
    ctx.sessionPersistence = {
      list: async () => {
        listings++;
        return [{header:{id:live.id},revision:"live-listed-too"}, {header:{id:closed.id},revision:closed.revision}];
      },
      async open(id, access) {
        assert.equal(id,closed.id); assert.equal(access,"read"); opened++;
        return {inheritedEventCount:2, read: async offset => {
          assert.equal(offset,2); return {events:closed.events.slice(offset)};
        }, close:async () => {released++;}};
      },
    };
    host.apply(ctx,{storeDir:dir});
    ctx.rec.injects.find(i=>i.names.includes("sessionPersistence")).cb(ctx);
    return { ctx, fetchImpl: async (path,init={}) => {
      const req=new Request(new URL(path,"http://localhost"),init);
      const r=ctx.rec.routes.find(route=>route.path===new URL(req.url).pathname && route.methods.includes(req.method));
      assert.ok(r,req.url); return r.fetch(req);
    } };
  }
  let mounted=mount(), sync;
  try {
    let view;
    sync=startWalletSync({fetchImpl:mounted.fetchImpl,ms:60_000,onState:v=>{view=v;}});
    await until(()=>view);
    assert.deepEqual(view.earned,{in:136,out:16,cacheRead:9,cacheWrite:3,total:164});
    assert.equal(view.balance,164);
    assert.ok((await sync.updateSettings({multiplier:.5})).ok);
    assert.equal(view.balance,82);
    const post=(name,body)=>mounted.fetchImpl("/api/dsh-planet/wallet/"+name,
      {method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
    const order={key:"plaza",what:"广场",amount:75};
    assert.equal((await (await post("spend",order)).json()).balance,7);
    assert.equal((await post("spend",{...order,key:"second"})).status,409);
    assert.ok((await sync.updateSettings({infinite:true})).ok);
    assert.equal(view.balance,null);
    sync.stop();
    mounted.ctx.rec.disposers.forEach(d=>d());
    mounted=mount();
    assert.equal((await (await post("spend",order)).json()).spent,75);
    assert.equal((await (await post("refund",{key:"plaza"})).json()).spent,0);
    assert.equal(opened,1,"unchanged archive reused across reads and restart");
    closed.revision="two";
    closed.events.push({...event(3,"assistant/message",sample(4,2)), data:{turn:2,step:1,usage:sample(4,2)}});
    const current=await (await post("settings",{infinite:false})).json();
    assert.equal(current.earned.total,170);
    assert.equal(current.balance,85);
    assert.equal(opened,2);
    assert.equal(released,opened);
    const scans = listings;
    history.push({seq:4,type:"assistant/message",data:{turn:2,step:1,usage:sample(4,2)}});
    assert.equal((await (await mounted.fetchImpl("/api/dsh-planet/wallet?poll=1")).json()).earned.total,176);
    assert.equal(listings,scans,"polling refreshes live usage without reopening the archive catalog");
    assert.equal((await (await mounted.fetchImpl("/api/dsh-planet/wallet")).json()).earned.total,176);
    assert.equal(listings,scans+1,"direct wallet reads refresh the complete corpus");
  } finally {
    sync?.stop();
    mounted.ctx.rec.disposers.forEach(d=>d());
    rmSync(dir,{recursive:true,force:true});
  }
});

test("client ↔ host: AI draft commit → auto-preset → built-in preset clears placements → undo & re-apply AI preset restores placements", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dshp-preset-placements-"));
  const ctx = fakeCtx();
  const realFetch = globalThis.fetch;
  let stop = null;
  try {
    host.apply(ctx, { storeDir: dir });
    const tools = new Map();
    ctx.rec.injects.find((i) => i.names.includes("tools")).cb({ tools: { register(d) { tools.set(d.name, d); } } });
    const ai = (name, args) => tools.get(name).execute(args, { agent: { session: { id: "builder" } } });
    const fetchImpl = async (input, init = {}) => {
      const url = new URL(String(input), "http://localhost");
      const route = ctx.rec.routes.find((r) => r.path === url.pathname);
      if (!route) return new Response(JSON.stringify({ error: "not found" }), { status: 404 });
      return route.fetch(new Request(url, { method: init.method ?? "GET", ...(init.body ? { body: init.body, headers: init.headers } : {}) }));
    };
    globalThis.fetch = fetchImpl;

    const key = "ws:cyber-isle";
    const island = {
      id: key, title: "赛博港", kind: "workspace", workspaceId: "cyber-isle", residents: 6, growth: { level: 5, size: 1.5 },
      style: { biome: "meadow", houseStyle: "cottage", terrain: "plain", palette: 0, extras: [], preset: null, custom: false },
    };
    const world = { islands: [island], people: [] };
    const styleChanges = [];
    const rt = {
      bpLocal: {}, blueprints: null, emit() {}, log() {}, fail() {},
      setIslandStyle(id, partial) { styleChanges.push([id, partial]); island.style = { ...island.style, ...partial }; },
    };
    stop = startBlueprintSync({
      fetchImpl, ms: 40, world: () => world,
      onState: (s) => { rt.blueprints = s; rt.bpLocal = pruneLocalEdits(rt.bpLocal, s); },
    });
    rt.blueprintPoke = stop.poke;
    const shown = () => withBlueprints(world, withLocalEdits(rt.blueprints, rt.bpLocal)).islands[0];
    await until(() => rt.blueprints?.status === "ok" && rt.blueprints.catalogAt && rt.blueprints.drafts);

    // 1. AI imports a custom model and places it alongside a built-in building in a draft
    const towerPath = join(dir, "tower.json");
    writeFileSync(towerPath, JSON.stringify({ parts: [{ shape: "box", size: [20, 80, 20], color: "#45e0ff", mat: "glow" }] }));
    const tower = await ai("planet_asset_import", { path: towerPath, name: "霓虹塔" });
    assert.ok(tower.ok, JSON.stringify(tower));
    assert.ok((await ai("planet_island_apply", {
      key,
      blueprint: { v: 2, style: { houseStyle: "cyberpunk", biome: "city" }, plan: { kind: "grid", plaza: "big" }, coast: "seawall" },
      note: "赛博街区",
    })).ok);
    assert.ok((await ai("planet_draft_place", { key, placement: { asset: tower.asset.id, x: 0.08, z: 0.04, yaw: 0.5, scale: 1 }, note: "摆霓虹塔" })).ok);
    assert.ok((await ai("planet_draft_place", { key, placement: { builtin: "well", x: -0.06, z: -0.03, yaw: 0, scale: 1 }, note: "摆水井" })).ok);
    await until(() => rt.blueprints.drafts?.[key]?.stepCount === 3);

    // 2. Player commits draft → auto-saves AI preset WITH placements & madeFor
    const committed = await commitDraft(rt, shown(), { autoPreset: true });
    assert.ok(committed.ok && committed.preset, JSON.stringify(committed));
    await until(() => !rt.blueprints.drafts?.[key] && rt.blueprints.presets?.length === 1 && rt.blueprints.blueprints[key]?.current?.placements?.length === 2);
    const aiPreset = rt.blueprints.presets[0];
    assert.equal(aiPreset.blueprint.placements.length, 2);
    assert.deepEqual(aiPreset.madeFor, { key, r: 0.3 });

    // 3. Apply built-in 「中世纪城镇」 preset → AI placements disappear completely
    const medieval = builtinPresets().find((p) => p.icon === "medieval-town");
    assert.ok(medieval, "medieval-town built-in preset must exist");
    const appliedBuiltin = await applyPreset(rt, medieval, island);
    assert.ok(appliedBuiltin.ok);
    await until(() => rt.blueprints.blueprints[key]?.current && !rt.blueprints.blueprints[key].current.placements && !Object.keys(rt.bpLocal).length);
    assert.equal(rt.blueprints.blueprints[key].current.placements, undefined, "built-in preset clears AI placements");
    assert.equal(rt.blueprints.blueprints[key].current.style, undefined, "built-in preset clears blueprint style");
    assert.equal(shown().style.houseStyle, "medieval", "island shows medieval house style");

    // 4. Undo immediately restores the pre-medieval AI placements!
    const undoRes = await fetchImpl("/api/dsh-planet/blueprints/undo", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key }),
    });
    assert.equal(undoRes.status, 200);
    rt.blueprintPoke();
    await until(() => rt.blueprints.blueprints[key]?.current?.placements?.length === 2);
    assert.equal(shown().style.houseStyle, "cyberpunk");

    // 5. Switch to built-in 「中世纪城镇」 again, then re-apply the saved AI preset → AI placements return!
    await applyPreset(rt, medieval, island);
    await until(() => rt.blueprints.blueprints[key]?.current && !rt.blueprints.blueprints[key].current.placements && !Object.keys(rt.bpLocal).length);
    assert.equal(rt.blueprints.blueprints[key].current.placements, undefined);

    const restored = await applyPreset(rt, aiPreset, island);
    assert.ok(restored.ok, JSON.stringify(restored));
    await until(() => rt.blueprints.blueprints[key]?.current?.placements?.length === 2);
    assert.equal(shown().style.houseStyle, "cyberpunk");
    assert.equal(rt.blueprints.blueprints[key].current.placements[0].asset, tower.asset.id);
    assert.equal(rt.blueprints.blueprints[key].current.placements[1].builtin, "well");
  } finally {
    stop?.();
    globalThis.fetch = realFetch;
    for (const d of ctx.rec.disposers) d();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("floatingDraftIslands: surfaces active drafts newest first, suppresses duplicates, reappears when panel closes", () => {
  const a = { id: "ws:a", title: "A", blueprint: { draft: { stepCount: 2, at: 1000 } } };
  const b = { id: "ws:b", title: "B", blueprint: { draft: { stepCount: 5, at: 2000 } } };
  const c = { id: "ws:c", title: "C", blueprint: { rev: 1 } };
  const world = { islands: [a, c], allIslands: [a, b, c] };

  assert.deepEqual(floatingDraftIslands(world).map((i) => i.id), ["ws:b", "ws:a"]);
  assert.deepEqual(floatingDraftIslands(world, { mkIslandId: "ws:b" }).map((i) => i.id), ["ws:a"]);
  assert.deepEqual(floatingDraftIslands(world, { unitIslandId: "ws:a" }).map((i) => i.id), ["ws:b"]);
  assert.deepEqual(floatingDraftIslands(world, { mkIslandId: "ws:b", unitIslandId: "ws:a" }), []);
  // Closing 自定义 immediately surfaces ws:b in the floating dock without needing to re-select it
  assert.deepEqual(floatingDraftIslands(world, { mkIslandId: null, unitIslandId: null }).map((i) => i.id), ["ws:b", "ws:a"]);
});

// Unit and client↔host tests for batch custom-model deletion and discard-draft asset cleanup helpers
// in src/client/bpEdit.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as host from "../lib/index.js";
import {
  batchDeleteNote,
  deleteAssetsBatch,
  discardDraft,
  discardDraftNote,
  fetchDraftCreatedAssets,
  pruneSelection,
  removeIdsFromSelection,
  selectAllIds,
} from "../src/client/bpEdit.js";

function jsonRes(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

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

test("fetchDraftCreatedAssets: returns created assets and gracefully falls back to [] on 404/network/invalid key", async () => {
  const seen = [];
  const sample = [{ id: "asset-1", name: "霓虹塔", type: "blocks", size: [40, 120, 40], triangles: 96, at: 1000, url: "/u" }];
  const okFetch = async (url, init) => {
    seen.push({ url, method: init.method });
    return jsonRes({ ok: true, assets: sample });
  };
  assert.deepEqual(await fetchDraftCreatedAssets("ws:my island", { fetchImpl: okFetch }), sample);
  assert.equal(seen[0].url, "/api/dsh-planet/drafts/created-assets?key=ws%3Amy%20island");
  assert.equal(seen[0].method, "GET");

  assert.deepEqual(await fetchDraftCreatedAssets("ws:old", { fetchImpl: async () => jsonRes({ error: "not found" }, 404) }), []);
  assert.deepEqual(await fetchDraftCreatedAssets("ws:down", { fetchImpl: async () => { throw new Error("ECONNREFUSED"); } }), []);
  assert.deepEqual(await fetchDraftCreatedAssets("", { fetchImpl: okFetch }), []);
  assert.equal(seen.length, 1, "empty key skips network call");
});

test("discardDraft: supports omitting deleteAssets and passing selected deleteAssets", async () => {
  const calls = [];
  let pokes = 0;
  const rt = { blueprintPoke() { pokes++; } };
  const fetchImpl = async (url, init) => {
    calls.push({ url, method: init.method, body: JSON.parse(init.body) });
    return jsonRes({ ok: true, deletedAssets: ["asset-a"], skippedAssets: [] });
  };

  await discardDraft(rt, { id: "ws:isle-1" }, { fetchImpl });
  assert.deepEqual(calls[0], { url: "/api/dsh-planet/drafts/discard", method: "POST", body: { key: "ws:isle-1" } });

  const r2 = await discardDraft(rt, { id: "ws:isle-1" }, { deleteAssets: ["asset-a", "asset-b"], fetchImpl });
  assert.deepEqual(calls[1].body, { key: "ws:isle-1", deleteAssets: ["asset-a", "asset-b"] });
  assert.deepEqual(r2.deletedAssets, ["asset-a"]);

  await discardDraft(rt, { id: "ws:isle-1" }, { deleteAssets: [], fetchImpl });
  assert.deepEqual(calls[2].body, { key: "ws:isle-1", deleteAssets: [] });
  assert.equal(pokes, 3);
});

test("deleteAssetsBatch: deduplicates, handles mixed ok/inUse/failed, pokes sync once, supports force", async () => {
  const requests = [];
  let pokes = 0;
  const rt = { blueprintPoke() { pokes++; } };
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    requests.push({ url, body });
    if (body.id === "a-use" && !body.force) {
      return jsonRes({ ok: false, errors: ["模型仍被引用"], code: "in_use", usedBy: [{ kind: "island", key: "ws:harbor", name: "港口" }] }, 409);
    }
    if (body.id === "a-bad") return jsonRes({ ok: false, errors: ["找不到资产"] }, 404);
    return jsonRes({ ok: true });
  };

  const r1 = await deleteAssetsBatch(rt, ["a-ok", "a-ok", " ", "a-use", "a-bad"], { force: false, fetchImpl });
  assert.equal(r1.ok, false);
  assert.deepEqual(r1.deleted, ["a-ok"]);
  assert.equal(r1.inUse.length, 1);
  assert.equal(r1.inUse[0].id, "a-use");
  assert.equal(r1.inUse[0].usedBy[0].key, "ws:harbor");
  assert.equal(r1.failed.length, 1);
  assert.equal(r1.failed[0].id, "a-bad");
  assert.equal(pokes, 1, "pokes once for the whole batch");
  assert.equal(requests.length, 3, "duplicates and blank IDs filtered");

  const r2 = await deleteAssetsBatch(rt, ["a-use"], { force: true, fetchImpl });
  assert.equal(r2.ok, true);
  assert.deepEqual(r2.deleted, ["a-use"]);
  assert.deepEqual(r2.inUse, []);
  assert.deepEqual(r2.failed, []);
  assert.equal(pokes, 2);
  assert.deepEqual(requests[3].body, { id: "a-use", force: true });

  // No poke when nothing deleted
  const r3 = await deleteAssetsBatch(rt, ["a-bad"], { force: false, fetchImpl });
  assert.equal(r3.ok, false);
  assert.equal(pokes, 2);
});

test("selection and status note helpers: selectAllIds, removeIdsFromSelection, pruneSelection, batchDeleteNote, discardDraftNote", () => {
  let sel = new Set(["a"]);
  sel = selectAllIds(sel, ["a", "b", "c", ""]);
  assert.deepEqual([...sel], ["a", "b", "c"]);
  sel = removeIdsFromSelection(sel, ["b"]);
  assert.deepEqual([...sel], ["a", "c"]);
  assert.deepEqual(pruneSelection(sel, new Set(["c", "d"])), ["c"]);
  assert.deepEqual(pruneSelection(sel, new Map([["a", { id: "a" }]])), ["a"]);
  assert.deepEqual(pruneSelection(sel, ["a", "c"]), ["a", "c"]);

  assert.equal(batchDeleteNote({ deleted: ["a", "b"], inUse: [], failed: [] }), "已删除 2 个模型");
  assert.equal(batchDeleteNote({ deleted: ["a"], inUse: [{ id: "b" }], failed: [] }), "已删除 1 个，1 个仍被岛屿、草稿或预设使用已跳过");
  assert.equal(batchDeleteNote({ deleted: [], inUse: [{ id: "b" }], failed: [] }), "1 个仍被岛屿、草稿或预设使用已跳过");
  assert.equal(batchDeleteNote({ deleted: 2, inUse: [{ id: "x" }], failed: [{ id: "y" }] }), "已删除 2 个，1 个仍被岛屿、草稿或预设使用已跳过，1 个删除失败");

  assert.equal(discardDraftNote({ ok: true }), "丢掉了，岛保持原样");
  assert.equal(discardDraftNote({ ok: true, deletedAssets: ["a", "b"], skippedAssets: [] }), "已丢弃草稿，并删除 2 个新造模型");
  assert.equal(discardDraftNote({ ok: true, deletedAssets: ["a"], skippedAssets: [{ id: "b", reason: "in use" }] }), "已丢弃草稿，删除 1 个模型，1 个仍被使用已保留");
  assert.equal(discardDraftNote({ ok: true, deletedAssets: [], skippedAssets: [{ id: "b", reason: "in use" }] }), "已丢弃草稿，1 个模型仍被使用已保留");
});

test("client ↔ host: discard draft selectively deletes newly created AI models and batch delete handles in-use models", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dshp-asset-ui-"));
  const ctx = fakeCtx();
  try {
    host.apply(ctx, { storeDir: dir });
    const tools = new Map();
    ctx.rec.injects.find((i) => i.names.includes("tools")).cb({ tools: { register(d) { tools.set(d.name, d); } } });
    const ai = (name, args, sessionId = "builder-1") => tools.get(name).execute(args, { agent: { session: { id: sessionId } } });
    const fetchImpl = async (input, init = {}) => {
      const url = new URL(String(input), "http://localhost");
      const method = (init.method ?? "GET").toUpperCase();
      const route = ctx.rec.routes.find((r) => r.path === url.pathname && (!r.methods || r.methods.includes(method)));
      if (!route) return jsonRes({ error: "not found" }, 404);
      return route.fetch(new Request(url, { method, ...(init.body ? { body: init.body, headers: init.headers } : {}) }));
    };

    const writeModel = (name, h) => {
      const p = join(dir, name);
      writeFileSync(p, JSON.stringify({ parts: [{ shape: "box", size: [20, h, 20], pos: [0, h / 2, 0], color: "#66ccff", mat: "toon" }] }));
      return p;
    };

    // 1. User imports a pre-existing model (reused later in the draft)
    const userRes = await fetchImpl("/api/dsh-planet/assets/import", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: writeModel("user.json", 30), name: "旧亭子" }),
    });
    const userAsset = (await userRes.json()).asset;
    assert.ok(userAsset?.id);

    // 2. AI session creates 2 models: one placed in draft, one abandoned intermediate model
    const aiPlaced = await ai("planet_asset_import", { path: writeModel("tower.json", 80), name: "霓虹塔" });
    const aiScratch = await ai("planet_asset_import", { path: writeModel("scratch.json", 50), name: "试做废案" });
    assert.ok(aiPlaced.ok && aiScratch.ok);

    const key = "ws:neon";
    assert.ok((await ai("planet_island_apply", {
      key,
      blueprint: {
        v: 2,
        style: { houseStyle: "cyberpunk" },
        placements: [
          { asset: aiPlaced.asset.id, x: 0.05, z: 0.05, yaw: 0, scale: 1 },
          { asset: userAsset.id, x: -0.05, z: 0.05, yaw: 0, scale: 1 },
        ],
      },
      note: "摆新旧模型",
    })).ok);

    // 3. fetchDraftCreatedAssets returns BOTH newly created AI models, excluding user's reused model
    const created = await fetchDraftCreatedAssets(key, { fetchImpl });
    const createdIds = created.map((a) => a.id).sort();
    assert.deepEqual(createdIds, [aiPlaced.asset.id, aiScratch.asset.id].sort());
    assert.ok(!createdIds.includes(userAsset.id), "reused user model excluded");

    // 4. Discard draft deleting ONLY aiScratch (keeping aiPlaced checked off)
    let pokes = 0;
    const rt = { blueprintPoke() { pokes++; } };
    const discarded = await discardDraft(rt, { id: key }, { deleteAssets: [aiScratch.asset.id], fetchImpl });
    assert.equal(discarded.ok, true);
    assert.deepEqual(discarded.deletedAssets, [aiScratch.asset.id]);
    assert.deepEqual(discarded.skippedAssets, []);
    assert.equal(pokes, 1);

    // Verify remaining assets on host
    const listAfterDiscard = (await (await fetchImpl("/api/dsh-planet/assets")).json()).assets.map((a) => a.id);
    assert.ok(!listAfterDiscard.includes(aiScratch.asset.id), "checked model deleted");
    assert.ok(listAfterDiscard.includes(aiPlaced.asset.id), "unchecked model preserved");
    assert.ok(listAfterDiscard.includes(userAsset.id), "reused model preserved");

    // 5. Commit a blueprint referencing userAsset so batch delete encounters 1 in-use + 1 unused
    const putBp = await fetchImpl("/api/dsh-planet/blueprints", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        key,
        by: "user",
        blueprint: { v: 2, placements: [{ asset: userAsset.id, x: 0, z: 0, yaw: 0, scale: 1 }] },
      }),
    });
    assert.equal(putBp.status, 200);

    const batch1 = await deleteAssetsBatch(rt, [aiPlaced.asset.id, userAsset.id], { force: false, fetchImpl });
    assert.equal(batch1.ok, false);
    assert.deepEqual(batch1.deleted, [aiPlaced.asset.id]);
    assert.equal(batch1.inUse.length, 1);
    assert.equal(batch1.inUse[0].id, userAsset.id);
    assert.deepEqual(batch1.failed, []);
    assert.equal(pokes, 2);

    const batchForce = await deleteAssetsBatch(rt, [userAsset.id], { force: true, fetchImpl });
    assert.equal(batchForce.ok, true);
    assert.deepEqual(batchForce.deleted, [userAsset.id]);
    assert.equal(pokes, 3);

    const listFinal = (await (await fetchImpl("/api/dsh-planet/assets")).json()).assets;
    assert.equal(listFinal.length, 0);
  } finally {
    for (const d of ctx.rec.disposers) d();
    rmSync(dir, { recursive: true, force: true });
  }
});

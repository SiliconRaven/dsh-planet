// A client hot-reloaded after an update while DSH still runs the old host (src/shared/hostFeatures.js):
// it names what waits for a restart and does not throw away what the old host cannot keep. The user
// lost an AI's whole city this way: a built-in preset cleared the placements, the player's presets
// (saved by the old host) had none.
import { test } from "node:test";
import assert from "node:assert/strict";
import { HOST_FEATURES_NEEDED, hostHas, hostMissing } from "../src/shared/hostFeatures.js";
import { HOST_FEATURES } from "../lib/index.js";
import { applyPreset, builtinPresets, savePreset } from "../src/client/bpEdit.js";

test("the host lists what the client needs; an old host (no /host route) lacks all of it; unknown is not old", () => {
  assert.deepEqual([...HOST_FEATURES].sort(), [...HOST_FEATURES_NEEDED].sort(), "host and client agree");
  assert.deepEqual(hostMissing({ features: [...HOST_FEATURES] }), []);
  assert.deepEqual(hostMissing({ features: [], old: true }), [...HOST_FEATURES_NEEDED]);
  assert.deepEqual(hostMissing(null), [], "before the first answer: no notice");
  assert.equal(hostHas(null, "presets.placements"), false);
});

function fakeRt(features) {
  const id = "ws:w1";
  const rt = {
    blueprints: { host: features ? { features } : null, blueprints: { [id]: { rev: 3, current: { v: 2, style: { houseStyle: "cyberpunk" }, placements: [{ builtin: "haloSpire", x: 0, z: 0, yaw: 0, scale: 1 }] } } } },
    bpLocal: {}, bpEditStatus: {}, emit() {}, setIslandStyle() {}, blueprintPoke() {},
  };
  return { rt, island: { id, style: { houseStyle: "cyberpunk" } } };
}

async function withFetch(fn) {
  const sent = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    sent.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : null });
    return new Response(JSON.stringify({ ok: true, rev: 4, id: "p1" }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try { return { result: await fn(), sent }; } finally { globalThis.fetch = real; }
}

test("a built-in preset on an old host keeps the placements and says why; on a new host they go", async () => {
  const medieval = builtinPresets().find((p) => p.style.houseStyle === "medieval") ?? builtinPresets()[0];
  {
    const { rt, island } = fakeRt([]);
    const { result, sent } = await withFetch(() => applyPreset(rt, medieval, island));
    const put = sent.find((s) => s.url.endsWith("/blueprints"));
    assert.ok(put, "the style still changes");
    assert.equal(put.body.blueprint.placements?.length, 1, "the placements stay");
    assert.match(result.warnings?.[0] ?? "", /重启一次 DSH/);
  }
  {
    const { rt, island } = fakeRt([...HOST_FEATURES]);
    const { result, sent } = await withFetch(() => applyPreset(rt, medieval, island));
    const put = sent.find((s) => s.url.endsWith("/blueprints"));
    assert.equal(put.body.blueprint.placements, undefined, "the placements go with the preset");
    assert.equal(result.warnings, undefined);
  }
});

test("saving a preset with placements on an old host warns that they were not kept", async () => {
  const blueprint = { v: 2, placements: [{ builtin: "haloSpire", x: 0, z: 0, yaw: 0, scale: 1 }] };
  const old = await withFetch(() => savePreset(fakeRt([]).rt, { name: "cyber", blueprint }));
  assert.match(old.result.warnings?.[0] ?? "", /没带上摆放的建筑/);
  const fresh = await withFetch(() => savePreset(fakeRt([...HOST_FEATURES]).rt, { name: "cyber", blueprint }));
  assert.equal(fresh.result.warnings, undefined);
});

test("the summary switch: the host keeps summary.mode in settings.json beside what else is there", async () => {
  const { mkdtempSync, writeFileSync, readFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { summarySettingsRoute } = await import("../lib/host-summary-store.js");
  const dir = mkdtempSync(join(tmpdir(), "dshp-summary-"));
  try {
    writeFileSync(join(dir, "settings.json"), JSON.stringify({ summary: { maxChars: 40 }, other: 1 }));
    const route = summarySettingsRoute(dir);
    const get = async () => (await route.fetch(new Request("http://x/api/dsh-planet/summaries/settings"))).json();
    const post = async (mode) => route.fetch(new Request("http://x/api/dsh-planet/summaries/settings", { method: "POST", body: JSON.stringify({ mode }) }));
    assert.equal((await get()).mode, "rule", "off by default");
    assert.equal((await (await post("model")).json()).mode, "model");
    assert.equal((await get()).mode, "model");
    assert.equal((await (await post("rule")).json()).mode, "rule");
    const file = JSON.parse(readFileSync(join(dir, "settings.json"), "utf8"));
    assert.deepEqual(file, { summary: { maxChars: 40, mode: "rule" }, other: 1 });
    assert.equal((await post("loud")).status, 400);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBlueprintHost } from "../lib/host-blueprints.js";
import { createDraftHost } from "../lib/host-drafts.js";

const path = "/api/dsh-planet/drafts", livePath = "/api/dsh-planet/blueprints";
const a = "ws:draft-a", b = "cwd:/work/draft-b";
const saved = { v: 2, style: { houseStyle: "wafu" } };
const planned = { v: 2, plan: { kind: "axis" } };
const first = { builtin: "well", x: 0.01, z: 0, yaw: 0, scale: 1 };
const second = { builtin: "fountain", x: 0.02, z: 0, yaw: 0, scale: 1 };

async function request(host, method, suffix, body) {
  const route = host.routes.find((entry) => entry.path === suffix);
  assert.ok(route?.methods.includes(method));
  const response = await route.fetch(new Request(`http://localhost${suffix}`, {
    method, body: body === undefined ? undefined : JSON.stringify(body),
  }));
  return { status: response.status, data: await response.json() };
}

async function fixture(t) {
  const storeDir = await mkdtemp(join(tmpdir(), "planet-drafts-"));
  t.after(() => rm(storeDir, { recursive: true, force: true }));
  let at = 10_000;
  const now = () => at;
  function start() {
    const blueprints = createBlueprintHost(storeDir, { now });
    return { blueprints, drafts: createDraftHost(storeDir, blueprints, { now }) };
  }
  return { ...start(), storeDir, start, advance(ms = 1) { at += ms; } };
}

test("draft PUT replaces the preview, records its initial live revision and keeps tokens private", async (t) => {
  const { blueprints, drafts, start, storeDir, advance } = await fixture(t);
  const initial = await blueprints.apply(a, saved);
  assert.ok(initial.ok);
  assert.deepEqual(await request(drafts, "GET", path), { status: 200, data: { drafts: {}, outcomes: {} } });

  const put = await request(drafts, "PUT", path, { key: a, blueprint: planned, by: "agent:designer", note: "\t定风格\n先试试" });
  assert.equal(put.status, 200, JSON.stringify(put.data));
  assert.equal(put.data.stepCount, 1);
  assert.deepEqual(put.data.changed, ["plan", "style"]);
  assert.deepEqual(blueprints.get(a).current, saved);
  const firstDisk = JSON.parse(await readFile(join(storeDir, "drafts.json"), "utf8"));
  assert.ok(firstDisk.drafts[a].token);

  advance(10);
  assert.ok((await blueprints.apply(a, { v: 2, style: { houseStyle: "chinese" } })).ok);
  assert.ok((await drafts.put(a, { ...planned, note: "细化" }, { by: "agent:designer" })).ok);
  const publicState = (await request(drafts, "GET", path)).data;
  const record = publicState.drafts[a];
  assert.equal(record.baseRev, initial.rev);
  assert.equal(record.stepCount, 2);
  assert.equal(Object.hasOwn(record, "token"), false);
  assert.deepEqual(record.steps.map(({ note }) => note), ["定风格 先试试", "细化"]);
  const secondDisk = JSON.parse(await readFile(join(storeDir, "drafts.json"), "utf8"));
  assert.notEqual(secondDisk.drafts[a].token, firstDisk.drafts[a].token);
  assert.deepEqual(start().drafts.status(a).draft, record);
  assert.equal((await request(drafts, "PUT", path, { key: a, blueprint: null })).status, 400);
  assert.equal((await request(drafts, "PUT", path, { key: a, blueprint: planned, by: "tester" })).status, 400);
  assert.equal((await request(drafts, "POST", `${path}/discard`, { key: b })).status, 404);
});

test("queued placement edits start from live and a draft preset replaces placements", async (t) => {
  const { blueprints, drafts } = await fixture(t);
  const initial = await blueprints.apply(a, saved);
  assert.ok(initial.ok);
  const edits = await Promise.all([
    drafts.place(a, first, { by: "agent:builder", note: "摆井" }),
    drafts.place(a, second, { by: "agent:builder", note: "摆喷泉" }),
  ]);
  assert.deepEqual(edits.map(({ stepCount }) => stepCount), [1, 2]);
  assert.deepEqual(drafts.status(a).draft.blueprint, { ...saved, placements: [first, second] });
  assert.equal((await drafts.remove(a, 2)).ok, false);
  assert.equal((await drafts.remove(a, 0, { note: "移走井" })).stepCount, 3);
  const preset = { name: "广场", blueprint: { v: 2, plan: { kind: "square" } } };
  const applied = await drafts.applyPreset(a, preset, { by: "agent:builder" });
  assert.ok(applied.ok, JSON.stringify(applied));
  assert.equal(applied.stepCount, 4);
  const { blueprint, steps, baseRev } = drafts.status(a).draft;
  assert.equal(blueprint.placements, undefined, "preset without placements clears draft placements");
  assert.equal(blueprint.plan.kind, "square");
  assert.equal(steps.at(-1).note, "套用预设：广场");
  assert.equal(baseRev, initial.rev);
  assert.deepEqual(blueprints.get(a).current, saved);
});

test("draft history keeps the last 200 steps in forward order without resetting the counter", async (t) => {
  const { drafts, start } = await fixture(t);
  const results = await Promise.all(Array.from({ length: 202 }, (_, i) => drafts.put(a, planned, { note: `第 ${i + 1} 步` })));
  assert.ok(results.every(({ ok }) => ok));
  assert.equal(results.at(-1).stepCount, 202);
  const reopened = start().drafts.status(a).draft;
  assert.equal(reopened.stepCount, 202);
  assert.equal(reopened.steps.length, 200);
  assert.equal(reopened.steps[0].note, "第 3 步");
  assert.equal(reopened.steps.at(-1).note, "第 202 步");
});

test("adopting and discarding record an outcome, and historical defaults are adoptable", async (t) => {
  const { blueprints, drafts, start, advance } = await fixture(t);
  const initial = await blueprints.apply(a, saved);
  assert.ok(initial.ok);
  assert.ok((await drafts.put(a, planned, { by: "agent:builder", note: "定布局" })).ok);
  advance(5);
  const accepted = await request(drafts, "POST", `${path}/commit`, { key: a });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.data));
  assert.equal(accepted.data.rev, initial.rev + 1);
  assert.deepEqual(drafts.status(a).outcome, { outcome: "committed", at: 10_005, rev: accepted.data.rev });
  assert.equal(drafts.status(a).draft, null);
  const materialized = (await request(blueprints, "GET", livePath)).data.islands[a];
  assert.equal(materialized.by, "agent:builder");
  assert.deepEqual(materialized.current, planned);
  assert.equal((await drafts.commit(a)).rev, accepted.data.rev);
  assert.equal(blueprints.get(a).rev, accepted.data.rev);

  const historical = await drafts.historical(a, { ok: true, blueprint: null, rev: 0 }, { by: "agent:builder" });
  assert.equal(historical.stepCount, 1);
  assert.equal(start().drafts.status(a).outcome.rev, accepted.data.rev, "a new draft retains the last outcome");
  assert.deepEqual(drafts.status(a).draft.blueprint, null);
  assert.equal(drafts.status(a).draft.steps[0].note, "撤回到第 0 版");
  assert.ok((await drafts.commit(a)).ok);
  assert.equal(blueprints.get(a).current, null);
  assert.equal(blueprints.get(a).history[0].note, "采用草稿：定布局");

  assert.ok((await drafts.put(b, saved)).ok);
  advance(5);
  assert.deepEqual(await request(drafts, "POST", `${path}/discard`, { key: b }), { status: 200, data: { ok: true } });
  const reopened = start().drafts;
  assert.equal(reopened.status(b).draft, null);
  assert.deepEqual(reopened.status(b).outcome, { outcome: "discarded", at: 10_010 });
  assert.equal(blueprints.get(b).rev, 0);
});

test("draft adoption recovers after the live write succeeds and retiring the draft file fails", async (t) => {
  const { blueprints, drafts, start, storeDir } = await fixture(t);
  assert.ok((await drafts.put(a, planned)).ok);
  const file = join(storeDir, "drafts.json"), backup = join(storeDir, "drafts.stale.json");
  await rename(file, backup);
  await mkdir(file);
  const accepted = await drafts.commit(a);
  assert.ok(accepted.ok, JSON.stringify(accepted));
  assert.ok(accepted.warnings.length);
  assert.equal(drafts.status(a).draft, null);
  assert.equal(blueprints.get(a).rev, accepted.rev);
  const intervening = await blueprints.apply(a, saved);
  assert.ok(intervening.ok);

  await rmdir(file);
  await rename(backup, file);
  const { blueprints: live, drafts: recovered } = start();
  assert.equal(recovered.status(a).draft, null);
  assert.equal(recovered.status(a).outcome.rev, accepted.rev);
  assert.equal((await recovered.commit(a)).rev, accepted.rev);
  assert.equal(live.get(a).rev, intervening.rev);
  assert.deepEqual(live.get(a).current, saved);
  const disk = JSON.parse(await readFile(file, "utf8"));
  assert.deepEqual(disk.drafts, {});
  assert.equal(disk.outcomes[a].rev, accepted.rev);
});

test("damaged draft files are protected and failure of the live write leaves a valid draft", async (t) => {
  const { drafts, start, storeDir } = await fixture(t);
  assert.ok((await drafts.put(a, planned)).ok);
  const file = join(storeDir, "drafts.json"), liveFile = join(storeDir, "blueprints.json");
  await mkdir(liveFile);
  const rejected = await request(drafts, "POST", `${path}/commit`, { key: a });
  assert.equal(rejected.status, 500);
  assert.deepEqual(drafts.status(a).draft.blueprint, planned);
  await rmdir(liveFile);

  const disk = JSON.parse(await readFile(file, "utf8"));
  disk.drafts[a].steps[0].changed = ["illegal"];
  const afterDamage = JSON.stringify(disk);
  await writeFile(file, afterDamage);
  const reopened = start().drafts;
  assert.equal((await request(reopened, "GET", path)).status, 500);
  assert.equal((await request(reopened, "PUT", path, { key: a, blueprint: saved })).status, 500);
  assert.equal((await request(reopened, "POST", `${path}/commit`, { key: a })).status, 500);
  assert.equal((await request(reopened, "POST", `${path}/discard`, { key: a })).status, 500);
  assert.equal(await readFile(file, "utf8"), afterDamage);
});

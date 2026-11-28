import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBlueprintHost } from "../lib/host-blueprints.js";

const path = "/api/dsh-planet/blueprints";
const catalogPath = "/api/dsh-planet/catalog";
const a = "ws:alpha", b = "cwd:C:\\work\\beta";
const medieval = { v: 1, style: { houseStyle: "medieval" } };
const research = { v: 1, style: { houseStyle: "research" } };
const catalog = {
  styles: ["medieval", "research"], biomes: [], terrains: [], extras: [], fillers: {}, leisure: {}, coasts: [], plans: [],
  islands: [{ key: a, title: "Alpha", kind: "workspace", level: 1, size: 2, style: "medieval" }],
};

function request(host, method, endpoint, body) {
  const url = new URL(endpoint, "http://localhost");
  const route = host.routes.find((r) => r.path === url.pathname);
  return route.fetch(new Request(url, { method, body: body === undefined ? undefined : JSON.stringify(body) }));
}

async function fixture(t, options) {
  const storeDir = await mkdtemp(join(tmpdir(), "planet-blueprints-"));
  t.after(() => rm(storeDir, { recursive: true, force: true }));
  let at = 10_000;
  const start = () => createBlueprintHost(storeDir, { ...options, now: () => at });
  return { host: start(), start, storeDir, advance(ms) { at += ms; } };
}

test("blueprint routes validate separately, publish revisions, and reload their catalog", async (t) => {
  const { host, start } = await fixture(t);
  assert.deepEqual(await (await request(host, "GET", path)).json(), { rev: 0, islands: {} });
  assert.deepEqual(host.islands().islands, []);
  const check = await request(host, "POST", `${path}/validate`, { key: a, blueprint: medieval });
  assert.equal(check.status, 200);
  const preview = await check.json();
  assert(preview.ok);
  assert(preview.warnings.length > 0);

  assert.equal((await request(host, "PUT", catalogPath, catalog)).status, 200);
  assert.deepEqual(start().islands().islands, catalog.islands);
  const put = await request(host, "PUT", path, { key: a, blueprint: medieval, by: "agent:test-session", note: "First edit" });
  assert.equal(put.status, 200);
  assert.equal((await put.json()).rev, 1);
  const snapshot = await (await request(host, "GET", path)).json();
  assert.deepEqual(snapshot, { rev: 1, islands: { [a]: { current: preview.normalized, rev: 1, at: 10_000, by: "agent:test-session" } } });
  assert.deepEqual(await (await request(start(), "GET", path)).json(), snapshot);

  const rejected = await request(host, "PUT", path, { key: "invalid", blueprint: medieval });
  assert.equal(rejected.status, 400);
  assert.equal((await rejected.json()).ok, false);
  assert.equal((await request(host, "PUT", path, { key: a, blueprint: medieval, by: "other" })).status, 400);
  assert.equal((await request(host, "POST", `${path}/validate`, {})).status, 400);
  const route = host.routes.find((r) => r.path === path);
  const direct = (endpoint, method, body) => route.fetch(new Request(`http://localhost${endpoint}`, { method, body }));
  assert.equal((await direct(`${path}/extra`, "GET")).status, 404);
  assert.equal((await direct(path, "POST")).status, 405);
  assert.equal((await direct(path, "PUT", "{")).status, 400);
  assert.equal((await direct(path, "PUT", '"' + "界".repeat(350_000) + '"')).status, 413);
  assert.equal(host.get(a).rev, 1);
});

test("concurrent edits have a global revision and repeated undo affects only that island", async (t) => {
  const { host, start } = await fixture(t);
  const changes = await Promise.all([
    host.apply(a, medieval, { by: "agent:writer", note: "First version" }), host.apply(b, research), host.apply(a, research),
  ]);
  assert.deepEqual(changes.map((result) => result.rev), [1, 2, 3]);
  assert.deepEqual(changes[2].changed, ["style"]);
  const unaffected = host.get(b);

  const reopened = start();
  const firstUndo = await request(reopened, "POST", `${path}/undo`, { key: a });
  assert.equal(firstUndo.status, 200);
  assert.equal((await firstUndo.json()).rev, 4);
  assert.deepEqual(reopened.get(a).current, medieval);
  assert.equal(reopened.get(a).history.find((version) => version.rev === 1).note, "First version");
  assert.equal((await reopened.undo(a)).rev, 5);
  assert.equal((await reopened.undo(a)).ok, false);
  assert.equal(reopened.get(a).current, null);
  assert.deepEqual(reopened.get(b), unaffected);
  assert.equal((await start().apply(a, medieval)).rev, 6);
});

test("history contains the last fifty backups and restores only a version belonging to its island", async (t) => {
  const { host, start } = await fixture(t);
  const results = await Promise.all(Array.from({ length: 52 }, (_, i) => host.apply(a, i % 2 ? research : medieval)));
  assert(results.every(({ ok }) => ok));
  const reopened = start();
  assert.equal(reopened.get(a).history.length, 5);
  const snapshot = await (await request(reopened, "GET", `${path}?key=${encodeURIComponent(a)}`)).json();
  assert.equal(snapshot.history.length, 50);
  assert.equal(snapshot.history[0].rev, 51);
  assert.equal(snapshot.history.at(-1).rev, 2);
  assert.equal((await request(reopened, "POST", `${path}/restore`, { key: a, rev: 1 })).status, 400);
  assert.equal((await request(reopened, "POST", `${path}/restore`, { key: b, rev: 2 })).status, 400);
  const restored = await request(reopened, "POST", `${path}/restore`, { key: a, rev: 51 });
  assert.equal(restored.status, 200);
  assert.equal((await restored.json()).rev, 53);
  assert.deepEqual(reopened.get(a).current, medieval);
  assert.equal((await reopened.undo(a)).rev, 54);
  assert.deepEqual(reopened.get(a).current, research);
});

test("commits validate model references against the current asset index", async (t) => {
  const ids = new Set(["clock"]);
  const { host, start } = await fixture(t, { assetIds: () => ids });
  assert.equal((await request(host, "PUT", catalogPath, catalog)).status, 200);
  const placement = { asset: "clock", x: 0.5, z: 0, yaw: 0, scale: 1 };
  const blueprint = { v: 2, placements: [placement] };
  const preview = await (await request(host, "POST", `${path}/validate`, { key: a, blueprint })).json();
  assert.deepEqual(preview.normalized, blueprint);
  assert((await host.apply(a, blueprint)).ok);

  ids.delete("clock");
  assert.deepEqual(start().get(a).current, blueprint);
  const applied = await host.apply(a, blueprint);
  assert(applied.ok);
  assert(applied.warnings.some((warning) => warning.includes("clock")));
  assert.deepEqual(host.get(a).current, { v: 2, placements: [] });
});

test("version notes are sanitized before writing, with the blueprint note as a fallback", async (t) => {
  const { host, start } = await fixture(t);
  await host.apply(a, { ...medieval, note: "\tFirst\u0000note" });
  await host.apply(a, { ...research, note: "unused" }, { note: `\u202eSecond\t${"𠮷".repeat(230)}` });
  await host.apply(a, medieval);
  const history = start().get(a).history;
  assert.equal(history[0].note, `Second ${"𠮷".repeat(193)}`);
  assert.equal(history[1].note, "First note");
});

test("a malformed on-disk history cannot be served or overwritten by a new edit", async (t) => {
  const { host, start, storeDir } = await fixture(t);
  await host.apply(a, medieval);
  await host.apply(a, research);
  const file = join(storeDir, "blueprints.json");
  const saved = JSON.parse(await readFile(file, "utf8"));
  saved[a].history[0].blueprint = { v: 2, placements: [{ asset: "../clock", x: 0, z: 0, yaw: 0, scale: 1 }] };
  const damaged = JSON.stringify(saved);
  await writeFile(file, damaged);

  const reopened = start();
  assert.deepEqual(await (await request(reopened, "GET", path)).json(), { rev: 0, islands: {} });
  assert.equal((await request(reopened, "PUT", path, { key: a, blueprint: medieval })).status, 500);
  assert.equal(await readFile(file, "utf8"), damaged);
});

test("crash reports mark and roll back the active revision only within one minute", async (t) => {
  const { host, start, advance } = await fixture(t);
  const endpoint = `${path}/mark-bad`;
  const report = (key, rev) => request(host, "POST", endpoint, { key, rev });
  await host.apply(a, medieval);
  await host.apply(b, research);
  const unaffected = host.get(b);
  await host.apply(a, research, { by: "agent:writer" });
  assert.equal((await report(a, 1)).status, 409);
  const rollback = await report(a, 3);
  assert.equal(rollback.status, 200);
  assert.equal((await rollback.json()).rev, 4);
  assert.equal((await report(a, 3)).status, 409);
  assert.deepEqual(host.get(b), unaffected);
  const resumed = start().get(a);
  assert.deepEqual(resumed.current, medieval);
  assert.deepEqual(resumed.history[0], { blueprint: research, rev: 3, at: 10_000, by: "agent:writer", bad: true });

  const next = await host.apply(a, research);
  advance(60_001);
  assert.equal((await report(a, next.rev)).status, 409);
  assert.equal(host.get(a).rev, next.rev);

  const latest = await host.apply(a, medieval);
  const [newEdit, stale] = await Promise.all([host.apply(a, research), report(a, latest.rev)]);
  assert.equal(stale.status, 409);
  assert.equal(host.get(a).rev, newEdit.rev);
});

test("a failed atomic rollback keeps in-memory state and can be retried", async (t) => {
  const { host, storeDir } = await fixture(t);
  const first = await host.apply(a, medieval);
  const before = host.get(a);
  const file = join(storeDir, "blueprints.json"), backup = join(storeDir, "blueprints.saved");
  await rename(file, backup);
  await mkdir(file);

  const report = () => request(host, "POST", `${path}/mark-bad`, { key: a, rev: first.rev });
  const failed = await report();
  assert.equal(failed.status, 500);
  assert.deepEqual(host.get(a), before);
  assert.equal(JSON.parse(await readFile(backup, "utf8"))[a].rev, first.rev);
  await rmdir(file);
  await rename(backup, file);
  const accepted = await report();
  assert.equal(accepted.status, 200);
  assert.equal((await accepted.json()).rev, first.rev + 1);
  assert.equal(host.get(a).current, null);
  assert.equal(host.get(a).history[0].bad, true);
});

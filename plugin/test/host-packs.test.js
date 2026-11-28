// node --test test/host-packs.test.js — the Host's pack routes (lib/host-packs.js), on temp folders.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPacksHandler, defaultPackDirs, packRoutes, PACK_FILE_PATH, PACKS_PATH } from "../lib/host-packs.js";

function setup() {
  const root = mkdtempSync(join(tmpdir(), "dshp-packs-"));
  const builtinDir = join(root, "builtin");
  const userDir = join(root, "user");
  const put = (dir, file, body) => { mkdirSync(join(dir, ...file.split("/").slice(0, -1)), { recursive: true }); writeFileSync(join(dir, file), body); };
  const glb = Buffer.from([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0]);
  // built-in: a model pack with a preview, an anims-only folder, a broken pack, a reserved name
  put(builtinDir, "blocks/pack.json", JSON.stringify({ id: "x", name: "积木", kind: "parts", rig: "chibi-rig-1", model: "model.glb", parts: { torso: "t" } }));
  put(builtinDir, "blocks/model.glb", glb);
  put(builtinDir, "blocks/preview.png", Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  put(builtinDir, "blocks/tex/face.png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 1]));
  put(builtinDir, "lively/anims.json", JSON.stringify({ id: "lively", name: "活泼", kind: "anims", poses: { cheer: { keys: [] } } }));
  put(builtinDir, "broken/pack.json", "{ nope");
  put(builtinDir, "nomodel/pack.json", JSON.stringify({ kind: "parts", model: "missing.glb", parts: {} }));
  put(builtinDir, "chibi/pack.json", JSON.stringify({ kind: "parts" }));
  // user: overrides "lively", adds its own pack (no preview)
  put(userDir, "lively/anims.json", JSON.stringify({ name: "我的活泼", kind: "anims", poses: { wave: {} } }));
  put(userDir, "maid/pack.json", JSON.stringify({ name: "女仆", kind: "parts", model: "m.glb", parts: {} }));
  put(userDir, "maid/m.glb", glb);
  // a secret next to the pack folders
  writeFileSync(join(root, "secret.txt"), "secret");
  return { root, builtinDir, userDir, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

const get = (handle, path) => handle(new Request(`http://localhost${path}`));

test("list: built-in and user packs and animation sets; user folders override; errors reported", async () => {
  const s = setup();
  try {
    const handle = createPacksHandler(s);
    const res = await get(handle, PACKS_PATH);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /application\/json/);
    const list = await res.json();
    assert.deepEqual(list.packs.map((p) => [p.id, p.source]), [["blocks", "builtin"], ["maid", "user"]]);
    const blocks = list.packs[0];
    assert.equal(blocks.name, "积木");
    assert.equal(blocks.pack.id, "blocks", "the folder name is the id");
    assert.equal(blocks.base, `${PACK_FILE_PATH}?id=blocks&path=`);
    assert.equal(blocks.preview, `${PACK_FILE_PATH}?id=blocks&path=preview.png`);
    assert.equal(list.packs[1].preview, null);
    assert.deepEqual(list.anims.map((a) => [a.id, a.source, a.name]), [["lively", "user", "我的活泼"]]);
    assert.equal(list.anims[0].url, `${PACK_FILE_PATH}?id=lively&path=anims.json`);
    const errs = Object.fromEntries(list.errors.map((e) => [e.id, e.error]));
    assert.ok(errs.broken, "bad json reported");
    assert.match(errs.nomodel, /missing/);
    assert.ok(!list.packs.some((p) => p.id === "chibi"), "reserved ids skipped");
  } finally { s.cleanup(); }
});

test("list works when the user folder does not exist", async () => {
  const s = setup();
  try {
    const handle = createPacksHandler({ builtinDir: s.builtinDir, userDir: join(s.root, "nope", "packs") });
    const list = await (await get(handle, PACKS_PATH)).json();
    assert.deepEqual(list.packs.map((p) => p.id), ["blocks"]);
    assert.deepEqual(list.anims.map((a) => a.source), ["builtin"]);
    const none = createPacksHandler({ builtinDir: join(s.root, "x"), userDir: join(s.root, "y") });
    assert.deepEqual(await (await get(none, PACKS_PATH)).json(), { v: 1, packs: [], anims: [], errors: [] });
  } finally { s.cleanup(); }
});

test("files: query and path forms, content types", async () => {
  const s = setup();
  try {
    const handle = createPacksHandler(s);
    const glb = await get(handle, `${PACK_FILE_PATH}?id=blocks&path=model.glb`);
    assert.equal(glb.status, 200);
    assert.equal(glb.headers.get("content-type"), "model/gltf-binary");
    assert.deepEqual([...new Uint8Array(await glb.arrayBuffer())].slice(0, 4), [0x67, 0x6c, 0x54, 0x46]);
    const pj = await get(handle, `${PACKS_PATH}/blocks/pack.json`);
    assert.equal(pj.status, 200);
    assert.equal(pj.headers.get("content-type"), "application/json");
    const png = await get(handle, `${PACKS_PATH}/blocks/preview.png`);
    assert.equal(png.headers.get("content-type"), "image/png");
    const nested = await get(handle, `${PACK_FILE_PATH}?id=blocks&path=${encodeURIComponent("tex/face.png")}`);
    assert.equal(nested.status, 200);
    assert.equal((await get(handle, `${PACKS_PATH}/blocks/tex%2Fface.png`)).status, 200);
    assert.equal((await get(handle, `${PACKS_PATH}/maid/m.glb`)).status, 200, "user pack files");
    assert.equal((await get(handle, `${PACKS_PATH}/lively/anims.json`)).status, 200);
    assert.equal((await get(handle, `${PACKS_PATH}/blocks/nope.png`)).status, 404);
    assert.equal((await get(handle, `${PACKS_PATH}/nope/model.glb`)).status, 404);
    assert.equal((await get(handle, `${PACKS_PATH}/blocks/tex`)).status, 404, "a folder is not a file");
    assert.equal((await handle(new Request(`http://localhost${PACKS_PATH}`, { method: "POST", body: "x" }))).status, 405);
  } finally { s.cleanup(); }
});

test("files: no path traversal", async () => {
  const s = setup();
  try {
    const handle = createPacksHandler(s);
    const bad = [
      `${PACK_FILE_PATH}?id=blocks&path=..%2F..%2Fsecret.txt`,
      `${PACK_FILE_PATH}?id=blocks&path=../broken/pack.json`,
      `${PACK_FILE_PATH}?id=blocks&path=tex/../../secret.txt`,
      `${PACK_FILE_PATH}?id=blocks&path=${encodeURIComponent(join(s.root, "secret.txt"))}`,
      `${PACK_FILE_PATH}?id=blocks&path=%2Fetc%2Fpasswd`,
      `${PACK_FILE_PATH}?id=blocks&path=..%5C..%5Csecret.txt`,
      `${PACK_FILE_PATH}?id=blocks&path=C:%2Fwindows%2Fwin.ini`,
      `${PACK_FILE_PATH}?id=blocks&path=model.glb%00.png`,
      `${PACK_FILE_PATH}?id=..&path=secret.txt`,
      `${PACK_FILE_PATH}?id=.&path=secret.txt`,
      `${PACK_FILE_PATH}?id=..%2Fbuiltin%2Fblocks&path=model.glb`,
      `${PACK_FILE_PATH}?id=blocks`,
      `${PACKS_PATH}/blocks/..%2F..%2Fsecret.txt`,
      `${PACKS_PATH}/..%2F/secret.txt`,
      `${PACKS_PATH}/blocks/%2E%2E/%2E%2E/secret.txt`,
    ];
    for (const p of bad) {
      const res = await get(handle, p);
      assert.ok(res.status === 400 || res.status === 404, `${p} → ${res.status}`);
      assert.notEqual(await res.text(), "secret", p);
    }
  } finally { s.cleanup(); }
});

test("files: a link out of the pack folder is not followed", async (t) => {
  const s = setup();
  try {
    // a directory junction works without admin rights on Windows; a file symlink may not
    mkdirSync(join(s.root, "outside"));
    writeFileSync(join(s.root, "outside", "secret.txt"), "secret");
    try { symlinkSync(join(s.root, "outside"), join(s.builtinDir, "blocks", "out"), "junction"); } catch { t.skip("cannot create links here"); return; }
    const res = await get(createPacksHandler(s), `${PACK_FILE_PATH}?id=blocks&path=out%2Fsecret.txt`);
    assert.equal(res.status, 404);
    assert.notEqual(await res.text(), "secret");
  } finally { s.cleanup(); }
});

test("packRoutes: exact-path routes for ctx.connection.fetch.register; default folders", async () => {
  const s = setup();
  try {
    const routes = packRoutes(s);
    assert.deepEqual(routes.map((r) => r.path), [PACKS_PATH, PACK_FILE_PATH]);
    for (const r of routes) { assert.deepEqual(r.methods, ["GET"]); assert.equal(r.requestBody, "buffered"); assert.equal(typeof r.fetch, "function"); }
    const list = await (await routes[0].fetch(new Request(`http://127.0.0.1${PACKS_PATH}`))).json();
    assert.equal(list.packs.length, 2);
    const d = defaultPackDirs();
    assert.match(d.builtinDir.replace(/\\/g, "/"), /\/plugin\/packs$/);
    assert.match(d.userDir.replace(/\\/g, "/"), /\/\.dsh\/dsh-planet\/packs$/);
  } finally { s.cleanup(); }
});

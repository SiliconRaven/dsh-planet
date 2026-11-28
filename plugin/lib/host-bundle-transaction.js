/** Importing several canonical asset directories and presets.json has one decision point:
 * the rename of the staged decision file. Before it, recovery retracts only this import's new
 * directories. After it, recovery only cleans up. Run recovery before loading the host indexes. */
import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, readFileSync, realpathSync, renameSync, rmSync, unlinkSync } from "node:fs";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { hostname } from "node:os";
import { atomicWriteJson } from "./host-summary-store.js";

const JOURNAL = ".bundle-import";
const OWNER = ".bundle-owner";
const DECISION = "decision.json";
const activeImports = new Set();
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const localAssetId = id => typeof id === "string" && id.startsWith("asset-") && UUID.test(id.slice(6));

function ownedDirectory(parent, name) {
  const path = join(parent, name);
  // Never move or recursively clean a link substituted for a transaction directory.
  if (!lstatSync(path).isDirectory() || realpathSync(path) !== join(realpathSync(parent), name)) {
    throw new Error("invalid bundle transaction directory");
  }
  return path;
}

function writerIsActive(manifest) {
  if (activeImports.has(manifest.token)) return true;
  if (manifest.host !== hostname() || manifest.platform !== process.platform || !Number.isSafeInteger(manifest.pid)
    || manifest.pid <= 0 || manifest.pid === process.pid) return false;
  try { process.kill(manifest.pid, 0); return true; }
  catch (error) { return error.code === "EPERM"; }
}

export function recoverBundleImport(storeDir, warn) {
  const root = resolve(storeDir), journal = join(root, JOURNAL);
  if (!existsSync(journal)) return { ok: true };
  let unpublished = true;
  try {
    ownedDirectory(root, JOURNAL);
    const manifest = JSON.parse(readFileSync(join(journal, "manifest.json"), "utf8"));
    if (manifest.v !== 1 || !UUID.test(manifest.token) || !Array.isArray(manifest.ids) || !manifest.ids.every(localAssetId)) {
      throw new Error("invalid bundle transaction record");
    }
    unpublished = existsSync(join(journal, DECISION));
    if (writerIsActive(manifest)) return { ok: false, unpublished };
    const assets = ownedDirectory(root, "assets");
    for (const id of manifest.ids) {
      const staged = join(journal, id), installed = join(assets, id);
      if (!existsSync(installed)) continue;
      if (existsSync(staged)) {
        // A genuine destination collision belongs to someone else. Two identically tagged
        // copies, however, cannot result from a rename; preserve the journal for recovery.
        const marker = join(installed, OWNER);
        if (existsSync(marker) && lstatSync(marker).isFile() && readFileSync(marker, "utf8") === manifest.token) {
          throw new Error("duplicate asset transaction directory");
        }
        continue;
      }
      ownedDirectory(assets, id);
      const marker = join(installed, OWNER);
      if (!unpublished && !existsSync(marker)) continue; // Cleanup can itself be retried.
      if (!lstatSync(marker).isFile() || readFileSync(marker, "utf8") !== manifest.token) throw new Error("asset owner mismatch");
      if (unpublished) renameSync(installed, staged);
      else unlinkSync(marker);
    }
    // Rename the whole finished journal out of the active name before recursive removal.
    // A crash during deletion must never look like a new uncommitted import.
    const retiredName = ".bundle-retired-" + randomUUID(), retired = join(root, retiredName);
    renameSync(journal, retired);
    try { rmSync(ownedDirectory(root, retiredName), { recursive: true, force: true }); }
    catch { warn?.("[dsh-planet] bundle cleanup left a retired staging directory"); }
    return { ok: true };
  } catch {
    warn?.("[dsh-planet] bundle import recovery could not finish; the journal has been preserved");
    return { ok: false, unpublished };
  }
}

export async function persistBundleImport(storeDir, fresh, nextPresets, warn) {
  const root = resolve(storeDir);
  await mkdir(root, { recursive: true });
  if (!recoverBundleImport(root, warn).ok) throw new Error("先前的分享包事务尚未恢复");
  if (!fresh.length) {
    if (nextPresets) await atomicWriteJson(join(root, "presets.json"), { presets: nextPresets });
    return;
  }
  await mkdir(join(root, "assets"), { recursive: true });
  const assets = ownedDirectory(root, "assets");
  const temp = await mkdtemp(join(root, ".bundle-staging-")), journal = join(root, JOURNAL);
  const token = randomUUID();
  let active = false;
  try {
    for (const { asset, filename, bytes } of fresh) {
      if (!localAssetId(asset.id) || !["model.glb","model.json"].includes(filename)) throw new Error("invalid local asset destination");
      const dir = join(temp, asset.id);
      await mkdir(dir);
      await writeFile(join(dir, OWNER), token);
      await writeFile(join(dir, filename), bytes);
      await writeFile(join(dir, "asset.json"), JSON.stringify(asset, null, 2));
    }
    await writeFile(join(temp, "manifest.json"), JSON.stringify({
      v: 1, token, ids: fresh.map(row => row.asset.id), host: hostname(), platform: process.platform, pid: process.pid,
    }));
    await writeFile(join(temp, DECISION), JSON.stringify(nextPresets ? { presets: nextPresets } : {}, null, 2));
    activeImports.add(token);
    await rename(temp, journal);
    active = true;
    for (const { asset } of fresh) {
      const destination = join(assets, asset.id);
      if (existsSync(destination)) throw new Error("new asset ID already exists");
      await rename(join(journal, asset.id), destination);
    }
    // Also commit asset-only imports atomically, without touching the player's preset file.
    await rename(join(journal, DECISION), nextPresets ? join(root, "presets.json") : join(journal, "committed"));
  } finally {
    activeImports.delete(token);
    if (active) recoverBundleImport(root, warn);
    else if (existsSync(temp)) {
      const name = basename(temp);
      await rm(ownedDirectory(root, name), { recursive: true, force: true });
    }
  }
}

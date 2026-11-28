#!/usr/bin/env node
// Link a local plugin package into the Windows DSH desktop profile for development.
//
//   node tools/dev-install.mjs install   <packageDir> [--profile <dir>]
//   node tools/dev-install.mjs uninstall <packageDir> [--profile <dir>]
//   node tools/dev-install.mjs status    <packageDir> [--profile <dir>]
//
// Mirrors what pnpm does for a `link:` dependency (manifest entry, bundle entry, node_modules
// junction, lockfile importer entry), the same way dsh-wsl's install-plugin.mjs does. The
// package's own cordis.patch.yml is merged by DSH through `dsh.bundle.patch`, so the profile's
// patch layer is not touched. Every profile file changed is backed up once as
// <file>.bak-before-dsh-planet. Restart DSH afterwards (a replaced package needs a fresh module
// generation).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const BACKUP_SUFFIX = ".bak-before-dsh-planet";

function parse(argv) {
  const o = { action: argv[0], pkgDir: argv[1] && path.resolve(argv[1]),
    profile: path.join(os.homedir(), ".dsh", "profiles", "desktop") };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === "--profile") o.profile = path.resolve(argv[++i]);
    else throw new Error(`unknown option: ${argv[i]}`);
  }
  if (!o.pkgDir) throw new Error("missing <packageDir>");
  o.name = JSON.parse(fs.readFileSync(path.join(o.pkgDir, "package.json"), "utf8")).name;
  return o;
}

const slash = (p) => p.split(path.sep).join("/");
const exists = (p) => { try { fs.lstatSync(p); return true; } catch { return false; } };
const isLink = (p) => { try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; } };
const backupOnce = (f) => { if (fs.existsSync(f) && !fs.existsSync(f + BACKUP_SUFFIX)) fs.copyFileSync(f, f + BACKUP_SUFFIX); };
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\/@-]/g, "\\$&");
const lockKey = (name) => (/^[@]/.test(name) ? `'${name}'` : name);

function stripLock(text, name) {
  return text.replace(new RegExp(`      ${escapeRe(lockKey(name))}:\\r?\\n        specifier: [^\\n]*\\n        version: [^\\n]*\\n`), "");
}

function install(o) {
  if (!fs.existsSync(path.join(o.profile, "package.json"))) throw new Error(`no profile at ${o.profile}`);
  const pkgPath = path.join(o.profile, "package.json");
  backupOnce(pkgPath);
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  pkg.dependencies ??= {};
  pkg.dependencies[o.name] = "link:" + slash(o.pkgDir);
  if (!pkg.dsh.profile.bundles.includes(o.name)) pkg.dsh.profile.bundles.push(o.name);
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");

  const link = path.join(o.profile, "node_modules", ...o.name.split("/"));
  if (exists(link) && !isLink(link)) throw new Error(`${link} is a real directory; refusing to replace it`);
  if (isLink(link)) fs.rmdirSync(link);
  fs.mkdirSync(path.dirname(link), { recursive: true });
  fs.symlinkSync(o.pkgDir, link, "junction");

  const lockPath = path.join(o.profile, "pnpm-lock.yaml");
  let lockNote = "no pnpm-lock.yaml";
  if (fs.existsSync(lockPath)) {
    backupOnce(lockPath);
    const lines = stripLock(fs.readFileSync(lockPath, "utf8"), o.name).split("\n");
    const start = lines.findIndex((l) => l.trim() === "dependencies:") + 1;
    if (start > 0) {
      let at = start;
      for (; at < lines.length && lines[at].startsWith("      "); at++) {
        if (/^ {6}\S/.test(lines[at]) && lines[at].trim().replace(/:$/, "").replace(/^'|'$/g, "") > o.name) break;
      }
      const rel = slash(path.relative(o.profile, o.pkgDir));
      lines.splice(at, 0, `      ${lockKey(o.name)}:`, `        specifier: link:${slash(o.pkgDir)}`, `        version: link:${rel}`);
      fs.writeFileSync(lockPath, lines.join("\n"));
      lockNote = "entry added";
    } else lockNote = "unexpected layout; left unchanged";
  }
  console.log(`installed ${o.name}\n  package : ${o.pkgDir}\n  profile : ${o.profile}\n  link    : ${link}\n  lockfile: ${lockNote}`);
  console.log("Restart DSH to load it.");
}

function uninstall(o) {
  const pkgPath = path.join(o.profile, "package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  if (pkg.dependencies) delete pkg.dependencies[o.name];
  pkg.dsh.profile.bundles = pkg.dsh.profile.bundles.filter((b) => b !== o.name);
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
  const link = path.join(o.profile, "node_modules", ...o.name.split("/"));
  if (isLink(link)) fs.rmdirSync(link);
  const lockPath = path.join(o.profile, "pnpm-lock.yaml");
  if (fs.existsSync(lockPath)) fs.writeFileSync(lockPath, stripLock(fs.readFileSync(lockPath, "utf8"), o.name));
  console.log(`uninstalled ${o.name} from ${o.profile} (package directory left in place). Restart DSH.`);
}

function status(o) {
  const pkg = JSON.parse(fs.readFileSync(path.join(o.profile, "package.json"), "utf8"));
  const link = path.join(o.profile, "node_modules", ...o.name.split("/"));
  console.log(JSON.stringify({
    name: o.name,
    dependency: pkg.dependencies?.[o.name] ?? null,
    bundle: pkg.dsh.profile.bundles.includes(o.name),
    link: isLink(link) ? fs.readlinkSync(link) : exists(link) ? "(real directory)" : null,
  }, null, 2));
}

const o = parse(process.argv.slice(2));
const actions = { install, uninstall, status };
if (!Object.hasOwn(actions, o.action)) {
  console.error("usage: dev-install.mjs install|uninstall|status <packageDir>");
  process.exit(2);
}
actions[o.action](o);

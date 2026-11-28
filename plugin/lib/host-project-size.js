/**
 * Project size, for islands that grow by it (docs/M3b-world.md §13).
 *
 *   GET /api/dsh-planet/project-size?paths=<JSON array of folder paths>
 *     → { sizes: { [path]: { files, capped, at } | { error: "unreachable" | "not-a-folder" | "failed" } } }
 *
 * Counts the files of a project: in a git repository the files git tracks (`git ls-files`: what the
 * project is made of, without ignored output or downloads); elsewhere the files in the folder, with
 * dependencies, build output, version-control and editor folders and hidden files skipped. At most MAX_FILES files and TIME_MS per folder (capped: true when a
 * limit stopped the count). Reads directory listings only, never file contents. Results are cached per
 * path for TTL_MS; a scan in progress is shared. A WSL path (/home/…) on a Windows host is not reachable
 * from here: "unreachable" (the island then grows by its work).
 */
import { execFile } from "node:child_process";
import { opendir, stat } from "node:fs/promises";
import { isAbsolute, join } from "node:path";

const SKIP = new Set([
  "node_modules", ".git", ".hg", ".svn", "dist", "build", "out", "target", ".next", ".nuxt", ".cache", ".venv", "venv",
  "__pycache__", ".idea", ".vscode", "vendor", "bin", "obj", ".gradle", "Pods", "coverage", ".dsh", ".claude", ".turbo",
]);
const MAX_FILES = 50000;
const TIME_MS = 4000;
const TTL_MS = 30 * 60 * 1000;
const MAX_PATHS = 32;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Count the files under root (breadth first, limits as above). */
export async function countFiles(root, { maxFiles = MAX_FILES, timeMs = TIME_MS, now = Date.now } = {}) {
  const t0 = now();
  let files = 0, capped = false;
  const queue = [root];
  while (queue.length) {
    if (files >= maxFiles || now() - t0 > timeMs) { capped = true; break; }
    const dir = queue.shift();
    let handle;
    try { handle = await opendir(dir); } catch { continue; }
    for await (const d of handle) {
      if (d.name.startsWith(".")) continue;
      if (d.isDirectory()) { if (!SKIP.has(d.name)) queue.push(join(dir, d.name)); }
      else if (d.isFile()) { files++; if (files >= maxFiles) { capped = true; break; } }
    }
  }
  return { files, capped };
}

/** The number of files git tracks under root (null: not a git work tree, or no git). */
export function gitFileCount(root, { timeMs = TIME_MS } = {}) {
  return new Promise((resolve) => {
    execFile("git", ["-C", root, "ls-files", "-z"], { timeout: timeMs, maxBuffer: 256 * 1024 * 1024, windowsHide: true }, (err, out) => {
      if (err || typeof out !== "string") { resolve(null); return; }
      let n = 0;
      for (let i = 0; i < out.length; i++) if (out.charCodeAt(i) === 0) n++;
      resolve(n);
    });
  });
}

/** Files of a project: tracked by git when it is a repository, else counted in the folder. */
export async function projectFiles(root) {
  const tracked = await gitFileCount(root);
  if (tracked !== null && tracked > 0) return { files: tracked, capped: false, source: "git" };
  return { ...(await countFiles(root)), source: "folder" };
}

export function projectSizeRoutes({ platform = process.platform, clock = Date.now, count = projectFiles } = {}) {
  const cache = new Map(); // path → { at, value } | { pending }
  async function sizeOf(path) {
    if (typeof path !== "string" || !path) return { error: "failed" };
    // a POSIX path on a Windows host (a WSL project) cannot be listed from here
    if (platform === "win32" && path.startsWith("/")) return { error: "unreachable" };
    if (!isAbsolute(path)) return { error: "failed" };
    const hit = cache.get(path);
    if (hit?.value && clock() - hit.at < TTL_MS) return hit.value;
    if (hit?.pending) return hit.pending;
    const pending = (async () => {
      try {
        const st = await stat(path);
        if (!st.isDirectory()) return { error: "not-a-folder" };
        const r = await count(path);
        return { files: r.files, capped: r.capped, source: r.source ?? "folder", at: clock() };
      } catch {
        return { error: "failed" };
      }
    })();
    cache.set(path, { pending });
    const value = await pending;
    cache.set(path, { at: clock(), value });
    return value;
  }
  return [{
    path: "/api/dsh-planet/project-size",
    methods: ["GET"],
    requestBody: "buffered",
    async fetch(request) {
      let paths;
      try { paths = JSON.parse(new URL(request.url).searchParams.get("paths") ?? "[]"); } catch { return json({ error: "bad paths" }, 400); }
      if (!Array.isArray(paths)) return json({ error: "bad paths" }, 400);
      const list = [...new Set(paths.filter((p) => typeof p === "string"))].slice(0, MAX_PATHS);
      const sizes = {};
      for (const p of list) sizes[p] = await sizeOf(p);
      return json({ sizes });
    },
  }];
}

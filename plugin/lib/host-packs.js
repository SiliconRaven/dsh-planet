/**
 * dsh-planet — Host routes for character packs and animation sets (docs/M2-character-packs.md §2–4).
 *
 *   GET /api/dsh-planet/packs                        → the list (below)
 *   GET /api/dsh-planet/packs/file?id=<id>&path=<f>  → one file of a pack folder
 *   GET /api/dsh-planet/packs/<id>/<f>               → the same (path form; DSH's fetch registry
 *                                                      matches exact paths only, so in DSH the
 *                                                      query form is what the list hands out)
 *
 * Packs live in folders: built-in ones in the plugin's packs/ (next to lib/), the user's own in
 * ~/.dsh/dsh-planet/packs/ (may not exist). A folder with pack.json (kind "parts") is a model pack,
 * one with anims.json (kind "anims") an animation set; a folder may be both. The folder name is the
 * id; a user folder with the same name as a built-in one replaces it. Only files inside a listed
 * pack folder are served (no "..", no absolute paths, no links out of the folder).
 *
 * The list:
 *   { v: 1,
 *     packs: [{ id, name, kind: "parts", source: "builtin" | "user", base, preview: url | null, pack: <pack.json> }],
 *     anims: [{ id, name, kind: "anims", source, base, url }],
 *     errors: [{ id, source, file, error }] }
 * A file's URL is base + encodeURIComponent(file). The built-in code packs ("chibi" people and the
 * "default" moves) are not folders: the client always offers them.
 */
import { readdir, readFile, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const PACKS_PATH = "/api/dsh-planet/packs";
export const PACK_FILE_PATH = "/api/dsh-planet/packs/file";

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const RESERVED = new Set(["chibi", "default", "file"]);
const MAX_JSON = 2 * 1024 * 1024;
const MAX_FILE = 64 * 1024 * 1024;
const TYPES = {
  ".json": "application/json", ".glb": "model/gltf-binary", ".gltf": "model/gltf+json", ".bin": "application/octet-stream",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ktx2": "image/ktx2",
};

/** Default folders: built-in = <plugin>/packs, user = ~/.dsh/dsh-planet/packs. */
export function defaultPackDirs() {
  return {
    builtinDir: resolve(dirname(fileURLToPath(import.meta.url)), "..", "packs"),
    userDir: join(homedir(), ".dsh", "dsh-planet", "packs"),
  };
}

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});
const text = (msg, status) => new Response(msg, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

async function isDir(p) { try { return (await stat(p)).isDirectory(); } catch { return false; } }

async function readJson(file) {
  const st = await stat(file);
  if (!st.isFile()) throw new Error("not a file");
  if (st.size > MAX_JSON) throw new Error("too large");
  const raw = (await readFile(file, "utf8")).replace(/^﻿/, "");
  return JSON.parse(raw);
}

/** Pack folders by id: user folders override built-in ones. */
async function folders({ builtinDir, userDir }) {
  const out = new Map();
  for (const [source, dir] of [["builtin", builtinDir], ["user", userDir]]) {
    if (!dir || !(await isDir(dir))) continue;
    let names = [];
    try { names = await readdir(dir); } catch { continue; }
    for (const name of names.sort()) {
      if (!ID_RE.test(name) || RESERVED.has(name)) continue;
      const path = join(dir, name);
      if (await isDir(path)) out.set(name, { id: name, source, path });
    }
  }
  return out;
}

const fileUrl = (id) => `${PACK_FILE_PATH}?id=${encodeURIComponent(id)}&path=`;

/** The list of packs and animation sets (see the header). */
export async function listPacks(dirs) {
  const packs = [], anims = [], errors = [];
  for (const f of (await folders(dirs)).values()) {
    const base = fileUrl(f.id);
    const packFile = join(f.path, "pack.json");
    if (await exists(packFile)) {
      try {
        const pack = await readJson(packFile);
        if (!pack || typeof pack !== "object" || Array.isArray(pack)) throw new Error("pack.json is not an object");
        if (pack.kind !== "parts") throw new Error(`kind ${JSON.stringify(pack.kind)} (expected "parts")`);
        if (pack.rig !== undefined && pack.rig !== "chibi-rig-1") throw new Error(`rig ${JSON.stringify(pack.rig)} not supported`);
        const model = typeof pack.model === "string" ? pack.model : "model.glb";
        if (!(await safeFile(f.path, model))) throw new Error(`model file ${model} missing`);
        const prev = typeof pack.preview === "string" ? pack.preview : "preview.png";
        const hasPreview = !!(await safeFile(f.path, prev));
        packs.push({
          id: f.id, name: typeof pack.name === "string" && pack.name ? pack.name : f.id, kind: "parts", source: f.source,
          base, preview: hasPreview ? base + encodeURIComponent(prev) : null, pack: { ...pack, id: f.id },
        });
      } catch (err) { errors.push({ id: f.id, source: f.source, file: "pack.json", error: String(err?.message ?? err) }); }
    }
    const animFile = join(f.path, "anims.json");
    if (await exists(animFile)) {
      try {
        const a = await readJson(animFile);
        if (!a || typeof a !== "object" || Array.isArray(a)) throw new Error("anims.json is not an object");
        if (a.kind !== undefined && a.kind !== "anims") throw new Error(`kind ${JSON.stringify(a.kind)} (expected "anims")`);
        if (!a.poses || typeof a.poses !== "object") throw new Error("no poses");
        anims.push({
          id: f.id, name: typeof a.name === "string" && a.name ? a.name : f.id, kind: "anims", source: f.source,
          base, url: base + encodeURIComponent("anims.json"), poses: Object.keys(a.poses),
        });
      } catch (err) { errors.push({ id: f.id, source: f.source, file: "anims.json", error: String(err?.message ?? err) }); }
    }
  }
  return { v: 1, packs, anims, errors };
}

async function exists(p) { try { return (await stat(p)).isFile(); } catch { return false; } }

/**
 * The real path of `rel` inside the pack folder `dir`, or null if it is not a regular file there.
 * Rejects empty, absolute, drive-letter, backslash, NUL and dot-dot paths before touching the disk,
 * then checks the resolved real path is still inside the folder's real path (links cannot escape).
 */
async function safeFile(dir, rel) {
  if (typeof rel !== "string" || !rel || rel.length > 512) return null;
  if (rel.includes("\0") || rel.includes("\\") || rel.startsWith("/") || /^[A-Za-z]:/.test(rel)) return null;
  const segs = rel.split("/");
  if (segs.some((s) => s === "" || s === "." || s === "..")) return null;
  try {
    const root = await realpath(dir);
    const real = await realpath(join(dir, ...segs));
    if (!real.startsWith(root + sep)) return null;
    const st = await stat(real);
    return st.isFile() && st.size <= MAX_FILE ? real : null;
  } catch { return null; }
}

/** One file of a pack: 200 with its content type, 400 for a bad request, 404 when it is not there. */
export async function servePackFile(dirs, id, rel) {
  if (typeof id !== "string" || !ID_RE.test(id) || RESERVED.has(id)) return text("bad pack id", 400);
  if (typeof rel !== "string" || !rel) return text("bad path", 400);
  const f = (await folders(dirs)).get(id);
  if (!f) return text("no such pack", 404);
  const real = await safeFile(f.path, rel);
  if (!real) return text("not found", 404);
  const body = await readFile(real);
  return new Response(body, {
    status: 200,
    headers: {
      "content-type": TYPES[extname(real).toLowerCase()] ?? "application/octet-stream",
      "content-length": String(body.length),
      "cache-control": "no-cache",
      "x-content-type-options": "nosniff",
    },
  });
}

/**
 * Fetch handler for every route above. `dirs` = { builtinDir, userDir } (defaults: defaultPackDirs()).
 */
export function createPacksHandler(dirs = defaultPackDirs()) {
  return async function handle(request) {
    if (request.method !== "GET" && request.method !== "HEAD") return text("method not allowed", 405);
    let url;
    try { url = new URL(request.url, "http://localhost"); } catch { return text("bad url", 400); }
    const path = url.pathname;
    try {
      if (path === PACKS_PATH || path === `${PACKS_PATH}/`) return json(await listPacks(dirs));
      if (path === PACK_FILE_PATH) return await servePackFile(dirs, url.searchParams.get("id"), url.searchParams.get("path"));
      if (path.startsWith(`${PACKS_PATH}/`)) {
        // path form: /api/dsh-planet/packs/<id>/<file...> (each segment percent-encoded)
        const rest = path.slice(PACKS_PATH.length + 1).split("/");
        if (rest.length < 2) return text("not found", 404);
        let id, rel;
        try { id = decodeURIComponent(rest[0]); rel = rest.slice(1).map(decodeURIComponent).join("/"); } catch { return text("bad path", 400); }
        return await servePackFile(dirs, id, rel);
      }
      return text("not found", 404);
    } catch (err) {
      return text(`pack route failed: ${String(err?.message ?? err)}`, 500);
    }
  };
}

/**
 * Routes for ctx.connection.fetch.register (exact paths): the list and the file route.
 * In lib/index.js: `routes.push(...packRoutes())` inside apply(ctx), before the ctx.effect that
 * registers them.
 */
export function packRoutes(dirs = defaultPackDirs()) {
  const handle = createPacksHandler(dirs);
  return [
    { path: PACKS_PATH, methods: ["GET"], requestBody: "buffered", fetch: handle },
    { path: PACK_FILE_PATH, methods: ["GET"], requestBody: "buffered", fetch: handle },
  ];
}

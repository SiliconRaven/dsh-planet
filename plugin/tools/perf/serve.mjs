// A static file server for the dev pages (dev/harness.html loads ../dist/ and ../packs/): 127.0.0.1
// only, on a free port. No packages, so a fresh machine needs only Node.
import { createServer } from "node:http";
import { createReadStream, statSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".glb": "model/gltf-binary", ".gltf": "model/gltf+json", ".bin": "application/octet-stream",
  ".wasm": "application/wasm", ".ktx2": "image/ktx2", ".txt": "text/plain; charset=utf-8",
};

/** Serve `root` on 127.0.0.1; resolves with { port, close }. */
export function serve(root) {
  const base = normalize(root + sep);
  const server = createServer((req, res) => {
    let path;
    try {
      path = normalize(join(base, decodeURIComponent(new URL(req.url, "http://x").pathname)));
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (!path.startsWith(base)) { res.writeHead(403).end(); return; }
    let st;
    try { st = statSync(path); } catch { res.writeHead(404).end(); return; }
    if (st.isDirectory()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "content-type": TYPES[extname(path).toLowerCase()] ?? "application/octet-stream", "content-length": st.size, "cache-control": "no-store" });
    createReadStream(path).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve({ port: server.address().port, close: () => new Promise((r) => server.close(r)) }));
  });
}

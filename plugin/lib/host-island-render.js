import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { captureIsland } from "./host-island-browser.js";
import { islandPage } from "./host-island-page.js";

const bundle = new URL("./client.three.js", import.meta.url);

export function createIslandRenderer({ readModel, sceneBundle = bundle, capture = captureIsland }) {
  return async function render(snapshot, angles, { signal, night = false, focus = null, view = "overview" } = {}) {
    const prefix = "/" + randomUUID() + "/";
    const assets = (snapshot.assets ?? []).map(meta => ({ ...meta, url: prefix + "model/" + meta.id }));
    const allowed = new Set(assets.map(meta => meta.id));
    const normalizedView = view === "street" || view === "closeup" ? view : "overview";
    const normalizedFocus = focus && typeof focus === "object" && Number.isFinite(focus.x) && Number.isFinite(focus.z)
      ? { x: focus.x, z: focus.z }
      : null;
    const effectiveAngles = Array.isArray(angles) ? angles : [0, 1, 2];
    const data = JSON.stringify({
      island: snapshot.island,
      radius: snapshot.radius,
      personHeight: snapshot.personHeight,
      assets,
      night: Boolean(night),
      focus: normalizedFocus,
      view: normalizedView,
    });
    const server = createServer(async (request, response) => {
      response.setHeader("Cache-Control", "no-store");
      response.setHeader("X-Content-Type-Options", "nosniff");
      response.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' blob: data:");
      const send = (type, payload) => {
        response.setHeader("Content-Type", type);
        response.end(payload);
      };
      if (request.method !== "GET" || !request.url?.startsWith(prefix)) {
        response.writeHead(404).end();
        return;
      }
      const file = request.url.slice(prefix.length);
      try {
        if (file === "") send("text/html; charset=utf-8", islandPage);
        else if (file === "data") send("application/json", data);
        else if (file === "client.three.js") send("text/javascript", await readFile(sceneBundle));
        else if (file.startsWith("model/") && allowed.has(file.slice(6))) {
          const { bytes, asset } = await readModel(file.slice(6));
          send(asset.type === "glb" ? "model/gltf-binary" : "application/json", bytes);
        } else response.writeHead(404).end();
      } catch { response.writeHead(404).end(); }
    });
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    try {
      return await capture(`http://127.0.0.1:${server.address().port}${prefix}`, effectiveAngles, { signal });
    } finally {
      await new Promise(resolve => {
        server.close(resolve);
        server.closeAllConnections();
      });
    }
  };
}

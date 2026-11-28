import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { captureAsset } from "./host-island-browser.js";

const bundle = new URL("./client.three.js", import.meta.url);

export const assetPage = String.raw`<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; base-uri 'none'">
  <title>模型四视图</title>
  <link rel="icon" href="data:,">
  <style>
    html, body { margin: 0; width: 1200px; height: 900px; overflow: hidden; background: #eef2f7; }
    #sheet { display: block; width: 1200px; height: 900px; }
  </style>
</head>
<body>
  <canvas id="sheet" width="1200" height="900" aria-label="模型四视图"></canvas>
  <script>
  (() => {
    const canvas = document.getElementById("sheet");
    const frame = () => new Promise(requestAnimationFrame);
    const api = window.assetCapture = { ready: false };

    function loadScene(signal) {
      return new Promise((resolve, reject) => {
        let factory;
        window.__ModuleLoader__ = {
          load(definition) {
            if (definition.id === "dsh-planet" && definition.chunk === "client.three.js") factory = definition.factory;
          },
        };
        const script = document.createElement("script");
        const cleanup = () => {
          signal.removeEventListener("abort", abort);
          script.remove();
          delete window.__ModuleLoader__;
        };
        const abort = () => { cleanup(); reject(new Error("场景渲染脚本加载超时。")); };
        script.onerror = () => { cleanup(); reject(new Error("无法加载场景渲染脚本。")); };
        script.onload = () => {
          cleanup();
          if (typeof factory !== "function") return reject(new Error("场景渲染脚本缺少工厂入口。"));
          try {
            resolve(factory(() => { throw new Error("场景脚本请求了外部模块。"); }));
          } catch (error) {
            reject(error);
          }
        };
        signal.addEventListener("abort", abort, { once: true });
        script.src = "./client.three.js";
        document.head.append(script);
      });
    }

    async function initialize() {
      const signal = AbortSignal.timeout(12_000);
      const [data, scene] = await Promise.all([
        fetch("./data", { cache: "no-store", credentials: "same-origin", signal }).then((response) => {
          if (!response.ok) throw new Error("无法读取模型数据，HTTP " + response.status + "。");
          return response.json();
        }),
        loadScene(signal),
      ]);
      if (typeof scene.renderAssetSheet !== "function") throw new Error("场景脚本缺少模型四视图渲染入口。");
      await scene.renderAssetSheet(data.asset, {
        personHeight: data.personHeight,
        width: 1200,
        height: 900,
        canvas,
      });
      await frame();
      api.ready = true;
    }

    initialize().catch((error) => {
      api.error = String(error?.message || error);
    });
  })();
  </script>
</body>
</html>
`;

/**
 * Create a headless 4-view contact-sheet renderer for a single custom asset (blocks JSON or GLB).
 * Returns `async (assetMeta, { personHeight = 0.036, signal } = {}) => Promise<Buffer>`.
 */
export function createAssetRenderer({ readModel, sceneBundle = bundle, capture = captureAsset }) {
  return async function renderAsset(assetMeta, { personHeight = 0.036, signal } = {}) {
    const id = typeof assetMeta === "string" ? assetMeta : assetMeta?.id;
    if (typeof id !== "string" || !id.trim()) throw new Error("缺少模型 ID");
    const loaded = await readModel(id);
    if (!loaded?.bytes) throw new Error("无法读取模型文件");
    const prefix = "/" + randomUUID() + "/";
    const assetType = assetMeta?.type ?? loaded.asset?.type ?? "blocks";
    const assetInfo = {
      id,
      name: assetMeta?.name ?? loaded.asset?.name ?? id,
      type: assetType,
      size: assetMeta?.size ?? loaded.asset?.size ?? null,
      triangles: assetMeta?.triangles ?? loaded.asset?.triangles ?? null,
      url: prefix + "model",
    };
    const data = JSON.stringify({
      asset: assetInfo,
      personHeight: Number.isFinite(personHeight) && personHeight > 0 ? personHeight : 0.036,
    });
    const contentType = assetType === "glb" ? "model/gltf-binary" : "application/json";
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
        if (file === "") send("text/html; charset=utf-8", assetPage);
        else if (file === "data") send("application/json", data);
        else if (file === "client.three.js") send("text/javascript", await readFile(sceneBundle));
        else if (file === "model") send(contentType, loaded.bytes);
        else response.writeHead(404).end();
      } catch { response.writeHead(404).end(); }
    });
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    try {
      return await capture(`http://127.0.0.1:${server.address().port}${prefix}`, { signal });
    } finally {
      await new Promise(resolve => {
        server.close(resolve);
        server.closeAllConnections();
      });
    }
  };
}

import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname } from "node:path";
import { captureIsland } from "./host-island-browser.js";
import { islandPage } from "./host-island-page.js";

const bundle = new URL("./client.three.js", import.meta.url);
const defaultPackDir = new URL("../packs/whale-maid/", import.meta.url);
export const SHOT_VIEWPORT = Object.freeze({ width: 960, height: 600 });

const PACK_MIME = {
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".bin": "application/octet-stream",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const isVec3 = (v) => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === "number" && Number.isFinite(n));

let cachedPack = undefined;
async function loadDefaultPack() {
  if (cachedPack !== undefined) return cachedPack;
  try {
    const raw = (await readFile(new URL("pack.json", defaultPackDir), "utf8")).replace(/^\uFEFF/, "");
    const json = JSON.parse(raw);
    const model = typeof json.model === "string" && json.model && !json.model.includes("/") && !json.model.includes("\\") && !json.model.includes("..")
      ? json.model
      : "model.glb";
    const modelBytes = await readFile(new URL(model, defaultPackDir));
    cachedPack = {
      desc: { ...json, id: typeof json.id === "string" && json.id ? json.id : "whale-maid" },
      files: new Map([[model, { bytes: modelBytes, type: PACK_MIME[extname(model).toLowerCase()] ?? "application/octet-stream" }]]),
    };
  } catch {
    cachedPack = null;
  }
  return cachedPack;
}

/**
 * Normalize a single free-camera shot spec into island-local mm `{ label, from, lookAt, hour, fov, camera }`.
 * Supports both point-to-point (`from` + `lookAt` in mm) and polar orbit (`target`, `yaw`, `pitch`, `dist`).
 */
export function normalizeShot(spec, index = 0, defaultHour = 12) {
  const s = spec && typeof spec === "object" ? spec : {};
  const label = typeof s.label === "string" && s.label.trim() ? s.label.trim().slice(0, 80) : `视角 ${index + 1}`;
  const hour = Number.isFinite(s.hour) ? ((s.hour % 24) + 24) % 24 : defaultHour;
  const fov = Number.isFinite(s.fov) ? clamp(s.fov, 15, 90) : 42;

  if (isVec3(s.from)) {
    let from = [s.from[0], s.from[1], s.from[2]];
    const lookAt = isVec3(s.lookAt)
      ? [s.lookAt[0], s.lookAt[1], s.lookAt[2]]
      : isVec3(s.target)
        ? [s.target[0], s.target[1], s.target[2]]
        : [0, 40, 0];
    if (Math.hypot(from[0] - lookAt[0], from[1] - lookAt[1], from[2] - lookAt[2]) < 1) {
      from = [from[0], from[1], from[2] + 100];
    }
    return { label, from, lookAt, hour, fov, camera: { mode: "free", from, lookAt, hour, fov } };
  }

  const target = isVec3(s.target)
    ? [s.target[0], s.target[1], s.target[2]]
    : isVec3(s.lookAt)
      ? [s.lookAt[0], s.lookAt[1], s.lookAt[2]]
      : [0, 40, 0];
  const yaw = Number.isFinite(s.yaw) ? ((s.yaw % 360) + 360) % 360 : 0;
  const pitch = Number.isFinite(s.pitch) ? clamp(s.pitch, -20, 85) : 22;
  const dist = Number.isFinite(s.dist) && s.dist > 0 ? clamp(s.dist, 20, 3000) : 350;
  const yawRad = (yaw * Math.PI) / 180;
  const pitchRad = (pitch * Math.PI) / 180;
  const horiz = dist * Math.cos(pitchRad);
  const from = [
    target[0] + horiz * Math.sin(yawRad),
    Math.max(8, target[1] + dist * Math.sin(pitchRad)),
    target[2] + horiz * Math.cos(yawRad),
  ];
  const lookAt = target;
  return { label, from, lookAt, hour, fov, camera: { mode: "orbit", target, yaw, pitch, dist, from, lookAt, hour, fov } };
}

/** Normalize an array of 1–6 free-camera shots (returns null if shots is omitted or empty). */
export function normalizeShots(shots, defaultHour = 12) {
  if (shots == null) return null;
  if (!Array.isArray(shots)) throw new Error("shots 必须是数组");
  if (shots.length === 0) return null;
  if (shots.length > 6) throw new Error("shots 最多支持 6 个镜头");
  return shots.map((spec, index) => normalizeShot(spec, index, defaultHour));
}

export function createIslandRenderer({ readModel, sceneBundle = bundle, capture = captureIsland }) {
  return async function render(
    snapshot,
    angles,
    { signal, night = false, hour = null, focus = null, view = "overview", showPeople = true, shots = null } = {},
  ) {
    const prefix = "/" + randomUUID() + "/";
    const assets = (snapshot.assets ?? []).map(meta => ({ ...meta, url: prefix + "model/" + meta.id }));
    const allowed = new Set(assets.map(meta => meta.id));
    const normalizedView = view === "street" || view === "closeup" ? view : "overview";
    const normalizedFocus = focus && typeof focus === "object" && Number.isFinite(focus.x) && Number.isFinite(focus.z)
      ? { x: focus.x, z: focus.z }
      : null;
    const defaultHour = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : (night ? 22.5 : 12);
    const normalizedShots = normalizeShots(shots, defaultHour);
    const effectiveAngles = normalizedShots
      ? normalizedShots.map((_, i) => i)
      : (Array.isArray(angles) ? angles : [0, 1, 2]);
    const wantPeople = showPeople !== false;
    const pack = wantPeople ? await loadDefaultPack() : null;
    const characterPack = pack ? { ...pack.desc, base: prefix + "pack/" } : null;

    const data = JSON.stringify({
      island: snapshot.island,
      radius: snapshot.radius,
      personHeight: snapshot.personHeight,
      assets,
      night: Boolean(night),
      hour: defaultHour,
      focus: normalizedFocus,
      view: normalizedView,
      showPeople: wantPeople,
      characterPack,
      shots: normalizedShots ? normalizedShots.map(({ label, from, lookAt, hour: h, fov }) => ({ label, from, lookAt, hour: h, fov })) : null,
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
        } else if (pack && file.startsWith("pack/")) {
          const name = decodeURIComponent(file.slice(5));
          const entry = pack.files.get(name);
          if (entry) send(entry.type, entry.bytes);
          else response.writeHead(404).end();
        } else response.writeHead(404).end();
      } catch { response.writeHead(404).end(); }
    });
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    try {
      const captureOpts = normalizedShots
        ? { signal, viewport: SHOT_VIEWPORT, maxAngles: 6 }
        : { signal };
      const frames = await capture(`http://127.0.0.1:${server.address().port}${prefix}`, effectiveAngles, captureOpts);
      if (!normalizedShots) return frames;
      const shotResults = normalizedShots.map((shot, i) => ({
        label: shot.label,
        png: frames[i],
        width: SHOT_VIEWPORT.width,
        height: SHOT_VIEWPORT.height,
        camera: shot.camera,
      }));
      return { shots: shotResults, png: shotResults[0]?.png ?? null };
    } finally {
      await new Promise(resolve => {
        server.close(resolve);
        server.closeAllConnections();
      });
    }
  };
}

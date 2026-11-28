/** Local capture page. Data and the existing three.js chunk are served next to this page. */
export const islandPage = String.raw`<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; base-uri 'none'">
  <title>岛屿视图</title>
  <link rel="icon" href="data:,">
  <style>
    html, body { margin: 0; height: 100%; overflow: hidden; background: #0b1030; }
    #stage { position: absolute; inset: 0; pointer-events: none; }
    #stage .dpl-lbl, #stage .dpl-mark { display: none !important; }
  </style>
</head>
<body>
  <div id="stage" aria-label="岛屿与海面"></div>
  <script>
  (() => {
    const stage = document.getElementById("stage");
    const quarter = Math.PI / 4;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    // Overview angles: with the camera on the +Z side, +Z points down in the straight-down shot.
    const overviewAngles = [[0, Math.PI / 2 - 0.0001], [quarter, quarter], [5 * quarter, quarter], [2 * quarter, quarter]];
    // Street-level angles: low pitch (~0.35 rad) zoomed close to the street/plaza or focus point.
    const streetAngles = [[0.55, 0.35, 1.0], [Math.PI - 0.45, 0.35, 1.0], [-0.65, 0.55, 1.18], [Math.PI + 0.55, 0.38, 1.05]];
    // Close-up angles: medium-close elevated 3/4 (~0.55 rad) tightly framed around focus or center.
    const closeupAngles = [[quarter, 0.55, 1.0], [5 * quarter, 0.55, 1.0], [-quarter, 0.55, 1.0], [0, 1.05, 1.1]];
    const frame = () => new Promise(requestAnimationFrame);
    let engine, islandId, islandEntry, lastView;
    let viewMode = "overview", focusPoint = null, shotList = null;
    let moves = Promise.resolve();
    const api = window.islandCapture = {
      ready: false,
      async setAngle(index) {
        const maxIndex = shotList ? shotList.length - 1 : 3;
        if (!Number.isInteger(index) || index < 0 || index > maxIndex) throw new Error("取景编号超出范围。");
        const move = moves.then(async () => {
          if (!await initialized) throw new Error(api.error);
          api.ready = false;
          try {
            if (shotList) await showShot(index);
            else await showAngle(index);
            delete api.error;
            api.ready = true;
          } catch (error) {
            api.error = String(error.message || error);
            throw error;
          }
        });
        moves = move.catch(() => {});
        return move;
      },
    };

    function buildShowcasePeople(id) {
      return [
        { id: "show-stroll-1", islandId: id, state: "idle", activity: "stroll", house: 0 },
        { id: "show-stroll-2", islandId: id, state: "idle", activity: "stroll", house: 1 },
        { id: "show-house-1", islandId: id, state: "idle", spot: "house", pose: "stand", house: 0 },
        { id: "show-door-1", islandId: id, state: "idle", spot: "door", pose: "wave", house: 1 },
        { id: "show-work-1", islandId: id, state: "working", activity: "edit", house: 0 },
        { id: "show-plaza-1", islandId: id, state: "idle", spot: "plaza", pose: "cheer", house: 2 },
        { id: "show-work-2", islandId: id, state: "working", activity: "other", house: 2 },
      ];
    }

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

    async function waitFor(check, deadline, message) {
      for (;;) {
        const stats = engine.stats();
        if (stats.isContextLost) throw new Error("WebGL 上下文已断开。");
        if (check(stats)) return;
        if (performance.now() > deadline) throw new Error(message);
        await frame();
      }
    }

    // Fit the visible land and buildings, including the high points of custom models.
    // The scene camera uses a 36-degree vertical field of view and looks at the island's ground centre.
    function distanceFor(entry, yaw, pitch) {
      const sinY = Math.sin(yaw), cosY = Math.cos(yaw);
      const sinP = Math.sin(pitch), cosP = Math.cos(pitch);
      const vertical = Math.tan(Math.PI / 10) * 0.84;
      const horizontal = vertical * stage.clientWidth / stage.clientHeight;
      const groundY = entry.layout.groundY;
      let distance = 0.18;
      function fit(x, y, z) {
        const along = x * sinY + z * cosY;
        const height = y - groundY;
        const depth = along * cosP + height * sinP;
        const right = Math.abs(x * cosY - z * sinY);
        const up = Math.abs(height * cosP - along * sinP);
        distance = Math.max(distance, depth + Math.max(right / horizontal, up / vertical));
      }
      for (const field of ["toon", "hull", "glass", "cards", "lines"]) {
        const position = entry.built.detail[field]?.getAttribute("position");
        if (!position) continue;
        for (let i = 0; i < position.count; i++) fit(position.getX(i), position.getY(i), position.getZ(i));
      }
      if (entry.built.flagAt) fit(...entry.built.flagAt);
      return distance;
    }

    function localMaxHeight(entry, fx, fz, radius) {
      const groundY = entry.layout.groundY;
      const r2 = radius * radius;
      let maxH = 0;
      for (const field of ["toon", "glass"]) {
        const position = entry.built.detail[field]?.getAttribute("position");
        if (!position) continue;
        for (let i = 0; i < position.count; i++) {
          const dx = position.getX(i) - fx;
          const dz = position.getZ(i) - fz;
          if (dx * dx + dz * dz <= r2) {
            const h = position.getY(i) - groundY;
            if (h > maxH) maxH = h;
          }
        }
      }
      return maxH > 0.01 ? maxH : 0.09;
    }

    async function showShot(index) {
      const shot = shotList[index];
      const view = ["shot", index, shot.hour, shot.fov, shot.from.join(","), shot.lookAt.join(","), stage.clientWidth, stage.clientHeight].join("/");
      const stats = engine.stats();
      if (stats.isContextLost) throw new Error("WebGL 上下文已断开。");
      if (view === lastView) return;
      if (Number.isFinite(shot.hour)) engine.setHour(shot.hour);
      const ok = engine.setCaptureCamera(islandId, {
        from: shot.from.map((v) => v / 1000),
        lookAt: shot.lookAt.map((v) => v / 1000),
        fov: shot.fov,
      });
      if (!ok) throw new Error("自由相机参数无效。");
      if (!engine.renderCapture()) throw new Error("相机取景未能完成。");
      await frame();
      lastView = view;
    }

    async function showAngle(index) {
      const view = [index, viewMode, focusPoint ? (focusPoint.x + "," + focusPoint.z) : "", stage.clientWidth, stage.clientHeight].join("/");
      const stats = engine.stats();
      if (stats.isContextLost) throw new Error("WebGL 上下文已断开。");
      if (view === lastView) return;

      let yaw, pitch, dist, targetOffset = null;
      if (viewMode === "overview" && !focusPoint) {
        [yaw, pitch] = overviewAngles[index];
        dist = distanceFor(islandEntry, yaw, pitch);
      } else {
        const fx = focusPoint ? focusPoint.x : 0;
        const fz = focusPoint ? focusPoint.z : 0;
        const maxH = localMaxHeight(islandEntry, fx, fz, 0.15);
        const localSpan = clamp(maxH * 0.95 + 0.08, 0.12, 0.28);
        if (viewMode === "street") {
          const [y, p, scale] = streetAngles[index];
          yaw = y;
          pitch = p;
          const baseDist = focusPoint
            ? clamp(localSpan * 1.5, 0.22, 0.42)
            : clamp((islandEntry.r ?? 0.35) * 0.92, 0.24, 0.46);
          dist = baseDist * scale;
          targetOffset = [fx, clamp(maxH * 0.36, 0.032, 0.12), fz];
        } else {
          const [y, p, scale] = closeupAngles[index];
          yaw = y;
          pitch = p;
          const baseDist = focusPoint
            ? clamp(localSpan * 1.85, 0.28, 0.52)
            : clamp((islandEntry.r ?? 0.35) * 1.25, 0.32, 0.60);
          dist = baseDist * scale;
          targetOffset = [fx, clamp(maxH * 0.40, 0.03, 0.14), fz];
        }
      }
      const fromDir = islandEntry.dir.clone().set(Math.sin(yaw), 0, Math.cos(yaw)).applyQuaternion(islandEntry.quat);
      if (!Number.isFinite(dist)) throw new Error("岛屿的取景尺寸无效。");
      engine.focusIsland(islandId, { pitch, dist, fromDir, ms: 1, ...(targetOffset ? { targetOffset } : {}) });
      if (!engine.renderCapture()) throw new Error("相机取景未能完成。");
      await frame();
      lastView = view;
    }

    function localAsset(asset) {
      if (typeof asset?.url !== "string") return false;
      try {
        const url = new URL(asset.url, location.href);
        return url.origin === location.origin && url.protocol === location.protocol;
      } catch {
        return false;
      }
    }

    async function initialize() {
      const deadline = performance.now() + 18_000;
      const signal = AbortSignal.timeout(15_000);
      const [data, scene] = await Promise.all([
        fetch("./data", { cache: "no-store", credentials: "same-origin", signal }).then((response) => {
          if (!response.ok) throw new Error("无法读取岛屿数据，HTTP " + response.status + "。");
          return response.json();
        }),
        loadScene(signal),
      ]);
      const {
        island, assets, radius, personHeight,
        night = false, hour = null, focus = null, view = "overview",
        showPeople = true, characterPack = null, shots = null,
      } = data;
      if (!island || typeof island.id !== "string" || !island.id) throw new Error("岛屿数据缺少 key。");
      islandId = island.id;
      viewMode = view === "street" || view === "closeup" ? view : "overview";
      focusPoint = focus && typeof focus === "object" && Number.isFinite(focus.x) && Number.isFinite(focus.z)
        ? { x: focus.x, z: focus.z }
        : null;
      shotList = Array.isArray(shots) && shots.length > 0 ? shots : null;

      const defaultHour = Number.isFinite(hour) ? hour : (night ? 22.5 : 12);
      engine = scene.createPlanet({ personHeight, capture: true });
      engine.setHour(defaultHour);
      engine.setQuality("dpr-1");

      const assetList = Array.isArray(assets) ? assets.filter(localAsset) : [];
      const packReady = showPeople !== false && characterPack && typeof characterPack === "object"
        ? engine.setCharacterPack(characterPack).catch(() => null)
        : Promise.resolve();
      const assetsReady = engine.preloadCaptureAssets(assetList);
      await Promise.all([
        packReady,
        waitFor(assetsReady, deadline, "岛屿资产加载超时。"),
      ]);

      const people = showPeople !== false ? buildShowcasePeople(islandId) : [];
      engine.setWorld({
        islands: [island], people, residents: [], assets: assetList,
        planet: { radius },
      });
      engine.flushBuilds();
      if (showPeople !== false) engine.fastForward(2.0);
      islandEntry = engine.__islands().get(islandId);
      const blueprint = engine.blueprintStatus()[islandId];
      if (blueprint?.ok === false) throw new Error("岛屿蓝图构建失败。" + (blueprint.error || ""));
      if (!islandEntry || island.blueprint?.current && (!blueprint || blueprint.loading)) {
        throw new Error("岛屿或蓝图资产尚未构建完成。");
      }
      engine.attach(stage);
      await (shotList ? showShot(0) : showAngle(0));
      api.ready = true;
      return true;
    }
    const initialized = initialize().catch((error) => {
      api.error = String(error.message || error);
      return false;
    });
    window.addEventListener("pagehide", () => engine?.dispose(), { once: true });
  })();
  </script>
</body>
</html>
`;

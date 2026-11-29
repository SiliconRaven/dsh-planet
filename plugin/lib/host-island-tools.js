import { isBlueprintKey } from "./host-blueprints.js";
import { inspectBlocks } from "./host-assets.js";

const angles = ["俯视", "斜视一", "斜视二", "斜视三"];
const closeAngles = ["视角一", "视角二", "视角三", "视角四"];
const VIEWS = new Set(["overview", "street", "closeup"]);
const VIEW_LABELS = { overview: "俯瞰", street: "街道近景", closeup: "特写" };
const windowMs = 60_000;
const ISLAND_VIEW_MAX_PER_MIN = 15;
const ASSET_VIEW_MAX_PER_MIN = 12;

function round1(n) {
  const r = Math.round(n * 10) / 10;
  return r === 0 ? 0 : r;
}

const SHOT_KEYS = new Set(["label", "from", "lookAt", "target", "yaw", "pitch", "dist", "hour", "fov"]);

function isVec3(value) {
  return Array.isArray(value) && value.length === 3 && value.every(n => typeof n === "number" && Number.isFinite(n));
}

function validateShots(shots) {
  if (!Array.isArray(shots) || shots.length < 1 || shots.length > 6) {
    return { error: "shots 必须是包含 1 到 6 个镜头对象的数组。" };
  }
  const normalized = [];
  for (let i = 0; i < shots.length; i++) {
    const raw = shots[i];
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
      return { error: `shots[${i}] 必须是镜头配置对象。` };
    }
    for (const k of Object.keys(raw)) {
      if (!SHOT_KEYS.has(k)) return { error: `shots[${i}] 包含不支持的字段 ${k}。` };
    }
    const shot = {};
    if (raw.label !== undefined) {
      if (typeof raw.label !== "string") return { error: `shots[${i}].label 必须是字符串。` };
      const trimmed = raw.label.trim();
      if (trimmed) shot.label = Array.from(trimmed).slice(0, 80).join("");
    }
    const hasFrom = raw.from !== undefined, hasLookAt = raw.lookAt !== undefined;
    if (hasFrom !== hasLookAt) {
      return { error: `shots[${i}] 的 from 和 lookAt 必须成对填写。` };
    }
    if (hasFrom && hasLookAt) {
      if (!isVec3(raw.from) || !isVec3(raw.lookAt)) {
        return { error: `shots[${i}] 的 from 和 lookAt 必须是 3 个有限数字 [x, y, z]（岛内局部毫米 mm）。` };
      }
      if (Math.hypot(raw.from[0] - raw.lookAt[0], raw.from[1] - raw.lookAt[1], raw.from[2] - raw.lookAt[2]) <= 1e-3) {
        return { error: `shots[${i}] 的 from 和 lookAt 不能重合。` };
      }
      shot.from = [...raw.from];
      shot.lookAt = [...raw.lookAt];
    }
    if (raw.target !== undefined) {
      if (!isVec3(raw.target)) return { error: `shots[${i}].target 必须是 3 个有限数字 [x, y, z]（岛内局部毫米 mm）。` };
      shot.target = [...raw.target];
    }
    if (raw.yaw !== undefined) {
      if (typeof raw.yaw !== "number" || !Number.isFinite(raw.yaw)) return { error: `shots[${i}].yaw 必须是有限数字（度）。` };
      shot.yaw = raw.yaw;
    }
    if (raw.pitch !== undefined) {
      if (typeof raw.pitch !== "number" || !Number.isFinite(raw.pitch) || raw.pitch < -20 || raw.pitch > 85) {
        return { error: `shots[${i}].pitch 必须在 -20 到 85 度之间。` };
      }
      shot.pitch = raw.pitch;
    }
    if (raw.dist !== undefined) {
      if (typeof raw.dist !== "number" || !Number.isFinite(raw.dist) || raw.dist <= 0) {
        return { error: `shots[${i}].dist 必须是大于 0 的有限数字（毫米 mm）。` };
      }
      shot.dist = raw.dist;
    }
    if (raw.hour !== undefined) {
      if (typeof raw.hour !== "number" || !Number.isFinite(raw.hour) || raw.hour < 0 || raw.hour > 24) {
        return { error: `shots[${i}].hour 必须在 0 到 24 之间。` };
      }
      shot.hour = raw.hour;
    }
    if (raw.fov !== undefined) {
      if (typeof raw.fov !== "number" || !Number.isFinite(raw.fov) || raw.fov < 10 || raw.fov > 120) {
        return { error: `shots[${i}].fov 必须在 10 到 120 度之间。` };
      }
      shot.fov = raw.fov;
    }
    normalized.push(shot);
  }
  return { shots: normalized };
}

function validFocus(focus) {
  if (focus === null || typeof focus !== "object" || Array.isArray(focus)) return false;
  const keys = Object.keys(focus);
  if (keys.some(k => k !== "x" && k !== "z")) return false;
  return Number.isFinite(focus.x) && Number.isFinite(focus.z);
}

async function checkImageSupport(ctx, exec) {
  const routed = exec?.agent?.session?.requestHeader?.()?.config;
  const provider = routed?.provider ?? exec?.agent?.options?.provider;
  const model = routed?.model ?? exec?.agent?.options?.model;
  const llm = ctx.get?.("llm");
  const info = llm && provider && model
    ? await llm.resolveModelInfo(provider, model, exec?.signal).catch(() => null)
    : null;
  if (!info?.inputModalities?.includes("image")) return { ok: false, reason: "当前模型看不了图" };
  const attachments = ctx.get?.("attachments");
  if (!attachments?.imageLimits?.mediaTypes.includes("image/png")) return { ok: false, reason: "当前宿主的附件服务无法接收 PNG" };
  return { ok: true, attachments };
}

function formatAssetInfo(asset, bounds, warnings, personHeightMm) {
  const lines = [
    `名称：${asset.name}（${asset.id}）`,
    `类型：${asset.type}，尺寸：${asset.size.map(round1).join(" × ")} mm，三角形：${asset.triangles}`,
  ];
  if (bounds) {
    lines.push(`包围盒：min=[${bounds.min.join(", ")}] max=[${bounds.max.join(", ")}] center=[${bounds.center.join(", ")}] mm`);
  }
  lines.push(`小人参照身高：${round1(personHeightMm)} mm`);
  if (warnings?.length) {
    lines.push(`几何提醒：\n${warnings.map(w => `- ${w}`).join("\n")}`);
  }
  return lines.join("\n");
}

export function registerIslandTools(ctx, { read, render, renderAsset, assets, personHeight, now = Date.now }) {
  const calls = new Map();
  const assetCalls = new Map();
  const key = { type: "string", description: "岛屿 key，用 planet_islands 查询。" };
  const draft = { type: "boolean", description: "true 查看当前草稿。默认查看正式岛屿。" };
  // (decision 154: an AI checks what its rules grow into at each level, not only the island's own)
  const level = { type: "integer", minimum: 1, maximum: 6, description: "按这一级布局来看（1–6），默认岛现在的等级。用来检查 1/3/6 级各长成什么样。" };
  function register(name, description, properties, execute) {
    ctx.tools.register({
      name, description,
      parameters: { type: "object", properties, required: ["key"], additionalProperties: false },
      output: {
        schema: { type: "object" },
        render: (_args, value) => {
          if (Array.isArray(value.shotBlocks) && value.shotBlocks.length) {
            const blocks = value.text ? [{ type: "text", text: value.text }] : [];
            for (const shot of value.shotBlocks) {
              blocks.push({ type: "text", text: shot.caption });
              blocks.push({ type: "image", attachment: shot.attachment });
            }
            return blocks;
          }
          return [{ type: "text", text: value.text },
            ...(value.images ?? []).map(attachment => ({ type: "image", attachment }))];
        },
      },
      async execute(args, exec) {
        const { key, draft, angles, level, night, view, focus, showPeople, shots } = args ?? {};
        if (!isBlueprintKey(key)) return { text: "请填写 planet_islands 列出的岛屿 key。" };
        if (draft !== undefined && typeof draft !== "boolean") return { text: "draft 必须是布尔值。" };
        if (level !== undefined && (!Number.isInteger(level) || level < 1 || level > 6)) return { text: "level 必须是 1 到 6 的整数。" };
        if (angles !== undefined && (!Number.isInteger(angles) || angles < 1 || angles > 4)) return { text: "angles 必须是 1 到 4 的整数。" };
        if (night !== undefined && typeof night !== "boolean") return { text: "night 必须是布尔值。" };
        if (view !== undefined && (typeof view !== "string" || !VIEWS.has(view))) return { text: "view 必须是 overview、street 或 closeup。" };
        if (focus !== undefined && !validFocus(focus)) return { text: "focus 必须是包含有限数字 x 和 z 的对象，例如 { x: 0.05, z: -0.02 }。" };
        if (showPeople !== undefined && typeof showPeople !== "boolean") return { text: "showPeople 必须是布尔值。" };
        if (shots !== undefined) {
          const checked = validateShots(shots);
          if (checked.error) return { text: checked.error };
        }
        try { return await execute(args, exec); }
        catch { return { text: "暂时无法读取岛屿布局，请打开星球同步目录后重试。" }; }
      },
    });
  }

  const missing = { text: "岛屿目录里没有这座岛。请打开星球同步一次，再用 planet_islands 查询。" };
  register("planet_island_map", "查看岛的分区、语义锚点位置、道路、占地、空地和 ASCII 俯视图。编写生成规则（plan.zones / anchors / vignettes / stages）前请先看此图。可用 level 看某一级的布局。",
    { key, draft, level }, async ({ key, draft, level }) => {
      const island = await read(key, draft, level);
      return island ? { text: await island.map() } : missing;
    });

  register("planet_island_view", "在宿主的无头浏览器为一座岛截图，用来验收生成配方：默认渲染示例居民小人（showPeople: true）方便对照 36mm 身高与门洞比例；可用 level 分别看 1、3、6 级，用 view 选 overview/street/closeup + focus 对准建筑，用 night: true 看夜景；也支持传 shots（1–6 个自由 3D 机位，支持 from/lookAt 街道人眼或 target/yaw/pitch/dist 环绕与独立 hour）一次连拍多张带标签截图。当前模型不支持图片或机器没有浏览器时返回文字地图。每个会话每分钟最多 15 次。",
    {
      key, draft, level,
      angles: { type: "integer", minimum: 1, maximum: 4, description: "截图张数，默认 3（未传 shots 时生效）。" },
      night: { type: "boolean", description: "true 拍夜晚效果，检查灯光和窗户发光。默认白天。" },
      view: { type: "string", enum: ["overview", "street", "closeup"], description: "视角模式：overview（默认全岛）、street（街道高度近景，和玩家默认视角一致）、closeup（中近景特写）。" },
      focus: {
        type: "object",
        properties: { x: { type: "number" }, z: { type: "number" } },
        required: ["x", "z"],
        additionalProperties: false,
        description: "可选，岛内局部坐标（星球单位，与 planet_island_map 一致），配合 street 或 closeup 对准某栋楼或街口。",
      },
      showPeople: { type: "boolean", description: "是否在岛上渲染示例居民小人（36mm），默认 true，方便直观检查门洞与街道尺度。" },
      shots: {
        type: "array",
        minItems: 1,
        maxItems: 6,
        description: "可选，1–6 个自由 3D 机位。每项支持：1) 点对点 from/lookAt（岛内局部毫米 [x, y, z]，如街道人眼 [80, 45, 160] 看向 [0, 60, 0]）；2) 环绕 target（[x, y, z] mm，默认 [0, 40, 0]）、yaw（0–360°）、pitch（-20–85°）、dist（mm）。均可设 label、hour（0–24）、fov（度）。",
        items: {
          type: "object",
          properties: {
            label: { type: "string", description: "镜头标题。" },
            from: { type: "array", items: { type: "number" }, minItems: 3, maxItems: 3, description: "相机位置 [x, y, z]（岛内局部毫米 mm）。" },
            lookAt: { type: "array", items: { type: "number" }, minItems: 3, maxItems: 3, description: "相机看向目标 [x, y, z]（岛内局部毫米 mm）。" },
            target: { type: "array", items: { type: "number" }, minItems: 3, maxItems: 3, description: "环绕目标点 [x, y, z]（岛内局部毫米 mm）。" },
            yaw: { type: "number", description: "环绕水平角（度，0=+Z 南，90=+X 东）。" },
            pitch: { type: "number", description: "环绕俯仰角（度，-20 到 85）。" },
            dist: { type: "number", description: "环绕距离（毫米 mm）。" },
            hour: { type: "number", description: "该镜头时间（0–24 时，覆盖 night）。" },
            fov: { type: "number", description: "垂直视场角（度，10–120，默认 42）。" },
          },
          additionalProperties: false,
        },
      },
    },
    async ({ key, draft, level, angles: count = 3, night = false, view = "overview", focus, showPeople = true, shots }, exec) => {
      const at = now(), id = exec?.agent?.session?.id ?? "";
      for (const [session, times] of calls) if (at - times.at(-1) >= windowMs) calls.delete(session);
      const recent = (calls.get(id) ?? []).filter(time => at - time < windowMs);
      if (recent.length >= ISLAND_VIEW_MAX_PER_MIN) return { text: `此会话每分钟最多查看 ${ISLAND_VIEW_MAX_PER_MIN} 次截图。可继续使用 planet_island_map。` };
      calls.set(id, [...recent, at]);

      const island = await read(key, draft, level);
      if (!island) return missing;
      const fallback = async reason => ({ text: reason + "\n\n" + await island.map() });
      const support = await checkImageSupport(ctx, exec);
      if (!support.ok) return fallback(`${support.reason}，以下是文字地图。`);
      const focusPoint = focus ? { x: focus.x, z: focus.z } : null;
      const normalizedShots = shots !== undefined ? validateShots(shots).shots : undefined;
      try {
        const angleList = normalizedShots
          ? normalizedShots.map((_, i) => i)
          : Array.from({ length: count }, (_, i) => i);
        const rendered = await render(island.snapshot, angleList, {
          signal: exec?.signal,
          night,
          focus: focusPoint,
          view,
          showPeople,
          ...(normalizedShots ? { shots: normalizedShots } : {}),
        });
        const tags = [];
        if (level) tags.push(`按 ${level} 级`);
        if (!normalizedShots && view !== "overview") tags.push(VIEW_LABELS[view]);
        if (night && !normalizedShots) tags.push("夜晚");
        if (!normalizedShots && focusPoint) tags.push(`对准 (${round1(focusPoint.x * 1000) / 1000}, ${round1(focusPoint.z * 1000) / 1000})`);
        if (showPeople === false) tags.push("无小人");

        if (rendered && !Array.isArray(rendered) && Array.isArray(rendered.shots)) {
          const images = [], shotBlocks = [];
          for (const [i, shot] of rendered.shots.entries()) {
            const data = shot?.png;
            if (!data) continue;
            const attachment = await support.attachments.saveImage({
              data, mediaType: "image/png", name: `planet-island-shot-${i + 1}.png`,
            });
            const label = shot.label || normalizedShots?.[i]?.label || `镜头 ${i + 1}`;
            images.push(attachment);
            shotBlocks.push({ label, caption: `镜头 ${i + 1}：${label}`, attachment });
          }
          return {
            text: `岛屿自由机位截图${tags.length ? `（${tags.join("，")}）` : ""}，共 ${shotBlocks.length} 个镜头。需要精确坐标时请用 planet_island_map。`,
            images,
            shotBlocks,
          };
        }

        const frames = Array.isArray(rendered) ? rendered : (rendered?.png ? [rendered.png] : []);
        const images = [];
        for (const [i, data] of frames.entries()) {
          images.push(await support.attachments.saveImage({ data, mediaType: "image/png", name: `planet-island-${i + 1}.png` }));
        }
        const labels = view === "overview" ? angles : closeAngles;
        return {
          text: `岛屿截图${tags.length ? `（${tags.join("，")}）` : ""}，顺序为 ` + labels.slice(0, images.length).join("、") + "。需要精确坐标时请用 planet_island_map。",
          images,
        };
      } catch (error) {
        if (error?.code === "browser_unavailable") return fallback("这台机器上没找到可用的浏览器，只能看文字地图。");
        if (error?.code === "capture_busy") return fallback("正有一张岛屿截图在生成，以下是文字地图。");
        return fallback("这次截图未完成，以下是文字地图。");
      }
    });

  if (renderAsset && assets) {
    ctx.tools.register({
      name: "planet_asset_view",
      description: "在宿主的无头浏览器为单个自制模型生成四视图（正面 +Z / 侧面 +X / 俯视 +Y / 3/4 斜视），并附带 36mm 小人身高参照与地面网格，用来检查造型、比例、门洞高度、是否悬空或偏离原点。导入或更新模型后建议立刻查看。每个会话每分钟最多十二次。",
      parameters: {
        type: "object",
        properties: { id: { type: "string", description: "资产 ID，用 planet_assets 或 planet_asset_import 查询。" } },
        required: ["id"],
        additionalProperties: false,
      },
      output: {
        schema: { type: "object" },
        render: (_args, value) => [{ type: "text", text: value.text },
          ...(value.images ?? []).map(attachment => ({ type: "image", attachment }))],
      },
      async execute(args, exec) {
        const assetId = typeof args?.id === "string" ? args.id.trim() : "";
        if (!assetId) return { text: "请填写有效的资产 ID（用 planet_assets 查询）。" };

        const at = now(), sid = exec?.agent?.session?.id ?? "";
        for (const [session, times] of assetCalls) if (at - times.at(-1) >= windowMs) assetCalls.delete(session);
        const recent = (assetCalls.get(sid) ?? []).filter(time => at - time < windowMs);
        if (recent.length >= ASSET_VIEW_MAX_PER_MIN) return { text: `此会话每分钟最多查看 ${ASSET_VIEW_MAX_PER_MIN} 次模型四视图，请稍后再试。` };
        assetCalls.set(sid, [...recent, at]);

        const asset = assets.list().find(item => item.id === assetId);
        if (!asset) return { text: `找不到资产 ${assetId}。请先用 planet_assets 查询。` };

        let bounds = null, warnings = [];
        if (asset.type === "blocks" && typeof assets.readModel === "function") {
          try {
            const { bytes } = await assets.readModel(asset.id);
            const info = inspectBlocks(JSON.parse(bytes.toString("utf8")));
            bounds = info.bounds;
            warnings = info.warnings ?? [];
          } catch { /* fall back to metadata only */ }
        }
        const phRaw = typeof personHeight === "function" ? personHeight() : personHeight;
        const ph = Number.isFinite(phRaw) && phRaw > 0 ? phRaw : 0.036;
        const summary = formatAssetInfo(asset, bounds, warnings, ph * 1000);
        const fallback = reason => ({ text: `${reason}，以下是模型信息。\n\n${summary}` });

        const support = await checkImageSupport(ctx, exec);
        if (!support.ok) return fallback(support.reason);

        try {
          const png = await renderAsset(asset, { personHeight: ph, signal: exec?.signal });
          const image = await support.attachments.saveImage({
            data: png, mediaType: "image/png", name: `planet-asset-${asset.id}.png`,
          });
          return {
            text: `模型四视图（正面 +Z / 侧面 +X / 俯视 +Y / 3/4 斜视，含 ${round1(ph * 1000)}mm 小人参照）：\n${summary}`,
            images: [image],
          };
        } catch (error) {
          if (error?.code === "browser_unavailable") return fallback("这台机器上没找到可用的浏览器");
          if (error?.code === "capture_busy") return fallback("正有一张截图在生成");
          return fallback("这次模型截图未完成");
        }
      },
    });
  }
}

import { isBlueprintKey } from "./host-blueprints.js";

const PLANET_USAGE = [
  "用法",
  "/planet <改岛描述> · 让 AI 分步生成可预览的岛屿草稿",
  "/planet 预设 <名字> · 将预设直接应用到当前工作区岛屿",
  "/planet 撤销 · 恢复当前工作区岛屿的上一版蓝图",
].join("\n");

const commandError = (text) => ({ kind: "error", text });
const commandSuccess = (text) => ({ kind: "success", text });
const missingWorkspace = "当前对话没有可唯一确认的工作区。请在目标岛屿所属工作区的对话中运行此命令。";

function workspaceIslandKey(ctx, agent) {
  const id = agent?.session?.id;
  if (typeof id !== "string" || !id) return null;
  const registry = ctx.get("workspaceRegistry");
  const matches = (registry?.list() ?? []).filter((item) => item.sessionIds.includes(id));
  if (matches.length !== 1 || typeof matches[0].id !== "string") return null;
  const key = `ws:${matches[0].id}`;
  return isBlueprintKey(key) ? key : null;
}

function designPrompt(key) {
  return [
    key
      ? `当前对话所属岛屿的 key 是 ${JSON.stringify(key)}。请以它为目标。`
      : "先调用 planet_islands 列出可用岛屿，请玩家选定目标后再写入草稿。",
    "动手前先用 planet_guide 读教程（成长算法、内置预设是怎么设计的、地面、质量检查、模型、岛形），至少读 index、growth、presets 和 quality。",
    "先查看岛屿蓝图和草稿，用 planet_island_map 看清布局再放东西。用 planet_island_apply 写入第一步规划，附上简短的修改说明。能看图时，每做完一步用 planet_island_view（draft: true）查看效果。",
    "每一步的结果里都有「质量检查」（1/3/6 级，和内置预设同一套）：有问题先修好再继续，玩家会在预览卡上看到同样的问题。岛的形状也可以自己设计（plan.shape，见 planet_guide 的 shape）。",
    "每完成一个新模型就用 planet_asset_import 导入，再用 planet_draft_place 立即摆放到草稿。每步附一条简短说明，让玩家逐步看到预览。复用资产时只选 planet_assets 中 ai 为 true 的模型。",
    "把用户原文作为改岛要求。提醒玩家打开星球查看草稿，满意后点击「采用」。",
  ].join("\n");
}

function directResult(result, action) {
  if (result.ok) {
    const revision = Number.isSafeInteger(result.rev) ? `（版本 ${result.rev}）` : "";
    return commandSuccess(`${action}完成${revision}。`);
  }
  return commandError([`${action}失败。`, ...(result.errors ?? [])].join("\n"));
}

/** Freeze a message the way DSH's own messages are (they are published read-only). */
function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}
/**
 * A user-role message exactly as DSH builds one (@deepseek-ai/dsh-llm createUserMessage: the input
 * cloned, role "user", a fresh UUID id, frozen), without the plugin depending on that package: a
 * linked plugin cannot reach the copy inside DSH, and installing one just for this is not worth it.
 */
export function createUserMessage(input) {
  return deepFreeze(structuredClone({ ...input, role: "user", id: globalThis.crypto.randomUUID() }));
}

const defaultLoadUserMessage = async () => createUserMessage;

/** The optional UI command is registered globally; direct human controls do not need the message module. */
export function registerPlanetCommand(ctx, { presets, blueprints, loadUserMessage = defaultLoadUserMessage } = {}) {
  ctx.inject(["commands"], (commandCtx) => {
    let constructorPromise;
    async function handler(invocation) {
      const raw = invocation.rawInput;
      const input = raw.trim();
      if (!input || ["帮助", "help", "--help", "-h"].includes(input)) return commandSuccess(PLANET_USAGE);
      if (invocation.signal?.aborted) return commandError("改岛命令已取消。");

      const control = /^(预设|撤销)(?=\s|$)/u.exec(input)?.[0];
      if (control) {
        const tail = input.slice(control.length).trim();
        if (control === "预设" && !tail) return commandError("请提供要套用的预设名称。\n" + PLANET_USAGE);
        if (control === "撤销" && tail) return commandError("撤销命令无需额外参数。\n" + PLANET_USAGE);
        const key = workspaceIslandKey(commandCtx, invocation.agent);
        if (!key) return commandError(missingWorkspace);
        if (control === "预设") {
          if (!presets) return commandError("岛屿预设服务不可用。");
          return directResult(await presets.apply(key, tail, { by: "user" }), "套用预设");
        }
        if (!blueprints) return commandError("岛屿蓝图服务不可用。");
        return directResult(await blueprints.undo(key, { by: "user" }), "撤销蓝图");
      }

      constructorPromise ??= Promise.resolve().then(loadUserMessage).catch((error) => {
        commandCtx.logger?.warn?.(`[dsh-planet] /planet 用户消息构造器加载失败 ${error.message}`);
        return undefined;
      });
      const createUserMessage = await constructorPromise;
      if (invocation.signal?.aborted) return commandError("改岛命令已取消。");
      if (typeof createUserMessage !== "function") {
        return commandError("当前 DSH 宿主无法构造用户消息，请在对话框直接发送改岛描述。");
      }
      const key = workspaceIslandKey(commandCtx, invocation.agent);
      invocation.agent.followup(createUserMessage({
        content: [{ type: "text", text: designPrompt(key) }, { type: "text", text: raw }],
        source: { kind: "user" },
      }));
      return commandSuccess("已将改岛请求加入当前对话。打开星球可预览草稿，满意后点击「采用」。");
    }

    commandCtx.commands.register({
      name: "planet",
      description: "描述岛屿改造、套用预设或撤销改造",
      input: { hint: "<改岛描述> | 预设 <名字> | 撤销" },
      handler,
    });
  });
}

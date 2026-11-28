// What the client counts on the host for. After an update DSH hot-reloads the client at once but keeps
// running the old host until it restarts; in that window the client must not act as if the host had
// changed too (2026-11-26: a new client cleared an AI's whole city on a built-in preset while the old
// host had saved the player's presets without it). The host lists what it can do at GET /host.
export const HOST_FEATURES_NEEDED = Object.freeze(["presets.placements", "blueprint.remove", "blueprint.growth", "blueprint.recipe", "wallet", "island.view", "summaries.settings", "mods.planets", "history.totals"]);

/** What each feature is to the player, for the 「重启一次 DSH」 notice. */
export const HOST_FEATURE_NAMES = Object.freeze({
  "presets.placements": "预设带上摆放的建筑",
  "blueprint.remove": "删除规划器生成的建筑",
  "blueprint.growth": "预设成长规则",
  "blueprint.recipe": "AI 生成配方",
  wallet: "Token 钱包",
  "island.view": "AI 看岛",
  "summaries.settings": "一句话摘要开关",
  "mods.planets": "插件的星球",
  "history.totals": "装插件前的对话也算进岛的成长",
});

/** host: the /host answer, { features: [] } for a host without the route, null before the first answer. */
export const hostHas = (host, feature) => Array.isArray(host?.features) && host.features.includes(feature);

/** The features this client needs that the running host lacks ([] while unknown). */
export const hostMissing = (host) => (host ? HOST_FEATURES_NEEDED.filter((f) => !hostHas(host, f)) : []);

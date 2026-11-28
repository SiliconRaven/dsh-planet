// Switches for whole features of the client.
//
// MANUAL_BUILD: build mode (B), moving, rotating and deleting buildings by hand. Off since 2026-11-26: the
// island is planned again from its rules on every change, so a hand edit is a constraint the planner
// works around (a deleted lot is filled again, a moved building shifts its neighbours) and fights the
// island's growth. Players and AIs change the rules (style, preset, plan, growth); the planner places
// everything. Blueprints that already carry removes, replaces and placements still draw as before.
export const MANUAL_BUILD = false;

// ISLAND_KNOBS: 自定义's 外观 mixing (biome, terrain, house style, extras) and 规划 (streets, density,
// shape, coast, each building) tabs. Off since 2026-11-27: every combination of knobs could not be made
// to look right; the player picks one of the presets (designed whole: style, shape, plan, coast), its
// palette, its versions. Blueprints that already carry such fields still draw.
export const ISLAND_KNOBS = false;
// AI_ISLAND: 「让 AI 改这座岛」 and its doors; MODEL_LIBRARY: the 模型 tab (models the AIs made, shared by
// every island). Off 2026-11-27 with the knobs, back on 2026-11-28 (the player's call): an AI works with
// the same freedom as the developer, guided by planet_guide, and every draft step is checked like the
// built-in presets (the problems on the preview card before 采用).
export const AI_ISLAND = true;
export const MODEL_LIBRARY = true;

// WALLET_SETTINGS: Token 倍率 and 无限 Token controls in Settings. Hidden in UI; wallet still tracks usage.
export const WALLET_SETTINGS = false;

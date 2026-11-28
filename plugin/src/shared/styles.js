/**
 * Island looks (docs/M3b-world.md §4, §8.2): the dimensions a player can change, the presets, and how
 * an island picks its default look. Pure data + functions, shared by the model, the scene and the UI.
 */
import { hashString } from "./rules.js";

/** Each dimension: id → { name (Chinese), icon hint for the UI }. Order = order in the editor. */
export const BIOMES = {
  meadow: { name: "草原" }, forest: { name: "森林" }, sakura: { name: "樱花" }, autumn: { name: "秋枫" },
  tropical: { name: "热带" }, snow: { name: "雪原" }, oasis: { name: "沙漠绿洲" },
  jiangnan: { name: "江南水乡" }, highland: { name: "高原" }, city: { name: "都市" },
};
export const HOUSE_STYLES = {
  cottage: { name: "欧式小屋" }, wafu: { name: "和风町屋" }, nordic: { name: "北欧木屋" },
  mediterranean: { name: "地中海白墙蓝顶" }, steampunk: { name: "蒸汽工坊" }, mushroom: { name: "童话蘑菇屋" },
  chinese: { name: "新中式" }, outpost: { name: "工业前哨" },
  cyberpunk: { name: "赛博朋克" }, medieval: { name: "中世纪" }, research: { name: "研究所" },
};
export const TERRAINS = {
  plain: { name: "平原" }, hills: { name: "丘陵" }, cliffs: { name: "悬崖" }, lake: { name: "湖心" }, archipelago: { name: "群岛" },
};
export const EXTRAS = {
  windmill: { name: "风车" }, lighthouse: { name: "灯塔" }, sakura: { name: "樱花树" }, torii: { name: "鸟居" },
  flowerfield: { name: "花田" }, balloon: { name: "热气球" }, snowman: { name: "雪人" }, hotspring: { name: "温泉" },
  campfire: { name: "篝火" }, boardwalk: { name: "木栈道" }, gearTower: { name: "齿轮塔" }, airship: { name: "飞艇" },
  sailboat: { name: "帆船" }, stoneLantern: { name: "石灯笼" },
  pagoda: { name: "宝塔" }, archBridge: { name: "石拱桥" }, redLanterns: { name: "红灯笼" }, pavilion: { name: "凉亭" },
  moonGate: { name: "月洞门" }, conveyor: { name: "传送带" }, relayTower: { name: "中继塔" },
  neonSigns: { name: "霓虹招牌" }, holoTower: { name: "全息塔" }, castleTower: { name: "城堡塔楼" }, bannerPoles: { name: "旗帜" },
  radarDish: { name: "射电天线" }, weatherStation: { name: "气象站" },
};

/**
 * Colour sets per house style: roof, wall, trim (frames, beams), accent (doors, shutters, flags).
 * Tuned to sit next to the whale maid (indigo / light blue / white / gold) without copying her.
 */
export const PALETTES = {
  cottage: [
    { name: "靛蓝顶", roof: "#3F51B5", wall: "#F4EFE6", trim: "#5B4636", accent: "#E0B040" },
    { name: "砖红顶", roof: "#C2553D", wall: "#F6EBD9", trim: "#6B4A35", accent: "#3D6FB6" },
    { name: "苔绿顶", roof: "#5E8C4A", wall: "#EFE6D2", trim: "#5A4632", accent: "#D98C3F" },
    { name: "石板灰", roof: "#5D6675", wall: "#F1EEE8", trim: "#46413C", accent: "#C94F5A" },
    { name: "暖橙顶", roof: "#D9822B", wall: "#FBF1E1", trim: "#7A5234", accent: "#4F7FA8" },
  ],
  wafu: [
    { name: "墨瓦", roof: "#3B4250", wall: "#F2EAD8", trim: "#6E3B2A", accent: "#C8423A" },
    { name: "铜绿瓦", roof: "#4F8A7B", wall: "#F5EEDD", trim: "#5C3A2A", accent: "#D6A13B" },
    { name: "朱瓦", roof: "#B8473A", wall: "#F4ECDC", trim: "#4E3428", accent: "#2E5E8C" },
    { name: "藏青瓦", roof: "#2F3E66", wall: "#EFE6D3", trim: "#6A4630", accent: "#E2B65A" },
  ],
  nordic: [
    { name: "法伦红", roof: "#3E4148", wall: "#A8322D", trim: "#F3EFE6", accent: "#2F5D8A" },
    { name: "雾蓝", roof: "#3B3F46", wall: "#6E8FB3", trim: "#F4F1EA", accent: "#E0B040" },
    { name: "芥末黄", roof: "#40434A", wall: "#D9A83B", trim: "#F5F1E8", accent: "#3A6B4F" },
    { name: "松木", roof: "#4A3B33", wall: "#B98A5C", trim: "#F1E9DA", accent: "#B8473A" },
  ],
  mediterranean: [
    { name: "爱琴蓝", roof: "#2F6FB8", wall: "#FAFAF6", trim: "#2F6FB8", accent: "#E8B83F" },
    { name: "陶土顶", roof: "#C46A3D", wall: "#FBF6EC", trim: "#3F7FB0", accent: "#4E9C6A" },
    { name: "薄荷", roof: "#3FA38C", wall: "#FAF8F1", trim: "#2E7D9B", accent: "#E07A5F" },
    { name: "日落", roof: "#D35D4E", wall: "#FFF4E2", trim: "#3E6FA8", accent: "#F0C04A" },
  ],
  steampunk: [
    { name: "黄铜", roof: "#7A5530", wall: "#8C6B4F", trim: "#C9A24A", accent: "#3D6E7A" },
    { name: "铁灰", roof: "#4B4E55", wall: "#7E6F62", trim: "#B38B4A", accent: "#A8452F" },
    { name: "铜绿", roof: "#4E7D72", wall: "#8A6C52", trim: "#C59B4E", accent: "#7E3B2F" },
    { name: "煤黑", roof: "#2E2E33", wall: "#6D5A4B", trim: "#D2A24C", accent: "#5C8A9E" },
  ],
  outpost: [
    { name: "白板黄标", roof: "#4A5058", wall: "#E9ECEF", trim: "#2E3238", accent: "#F2C230" },
    { name: "灰板橙标", roof: "#3C4148", wall: "#C9CED4", trim: "#24282D", accent: "#E8772E" },
    { name: "雪白青灯", roof: "#56606B", wall: "#F3F5F7", trim: "#33393F", accent: "#3FC1C9" },
    { name: "军绿", roof: "#3E4A3C", wall: "#9AA58E", trim: "#262B24", accent: "#F2C230" },
  ],
  chinese: [
    { name: "白墙青瓦", roof: "#2F4A52", wall: "#F3F1EA", trim: "#B89A5A", accent: "#3FA6A0" },
    { name: "青瓦白墙", roof: "#3A4250", wall: "#F4F1EA", trim: "#5A3B2E", accent: "#B8322A" },
    { name: "琉璃黄瓦", roof: "#D9A53A", wall: "#A8322D", trim: "#3F2A22", accent: "#2E6B5A" },
    { name: "青绿琉璃", roof: "#2F6B5E", wall: "#EFE6D2", trim: "#8C2F28", accent: "#D6A13B" },
    { name: "黛瓦粉墙", roof: "#4A4A58", wall: "#F2E6DC", trim: "#6B3F2A", accent: "#3F7FA8" },
  ],
  cyberpunk: [
    { name: "霓虹粉", roof: "#2B2D42", wall: "#3A3F58", trim: "#14161F", accent: "#FF3EA5" },
    { name: "电光青", roof: "#23263A", wall: "#4A4E6B", trim: "#101218", accent: "#2EE6D6" },
    { name: "酸性绿", roof: "#262A33", wall: "#565C66", trim: "#15181D", accent: "#B6FF3B" },
    { name: "落日橙", roof: "#2E2433", wall: "#6B4A5E", trim: "#1A1420", accent: "#FF8A3D" },
  ],
  medieval: [
    { name: "灰石红瓦", roof: "#A8473A", wall: "#D9D2C3", trim: "#5A4433", accent: "#2F5D8A" },
    { name: "茅草顶", roof: "#C9A25A", wall: "#EDE3CE", trim: "#4E3A2A", accent: "#8A2F3A" },
    { name: "石板蓝顶", roof: "#4A5A6E", wall: "#CFC7B5", trim: "#3F332A", accent: "#C9A23B" },
    { name: "苔石", roof: "#5E6B4A", wall: "#BDB5A3", trim: "#4A3B2E", accent: "#A8322D" },
  ],
  research: [
    { name: "白蓝", roof: "#DDE3EA", wall: "#F7F9FB", trim: "#3A6FB0", accent: "#36C2E0" },
    { name: "白橙", roof: "#E3E6EA", wall: "#F6F6F4", trim: "#50565E", accent: "#F28C28" },
    { name: "银绿", roof: "#C9D1D6", wall: "#EEF2F2", trim: "#2F6E62", accent: "#5BD39A" },
    { name: "深空", roof: "#2E3644", wall: "#DCE2EA", trim: "#1E2430", accent: "#7C8CFF" },
  ],
  mushroom: [
    { name: "红伞白点", roof: "#D2453D", wall: "#F6EEDC", trim: "#7A5A3A", accent: "#F4E2B8" },
    { name: "紫伞", roof: "#8C5BB8", wall: "#F4ECDF", trim: "#6E5238", accent: "#F2D27A" },
    { name: "蓝伞", roof: "#3F7FC4", wall: "#F6EFE2", trim: "#6A4E36", accent: "#F7E4A8" },
    { name: "金伞", roof: "#D9A23B", wall: "#F7F0E2", trim: "#7A5632", accent: "#C8553D" },
  ],
};

/** Presets (M3b §4.3). Applying one replaces every dimension; the palette stays the island's own unless given. */
export const PRESETS = [
  { id: "sakura-town", name: "樱花和风町", biome: "sakura", houseStyle: "wafu", terrain: "hills", extras: ["torii", "stoneLantern", "sakura"], shape: "round" },
  { id: "aegean-harbor", name: "地中海港湾", biome: "tropical", houseStyle: "mediterranean", terrain: "cliffs", extras: ["lighthouse", "sailboat"], shape: "kidney" },
  { id: "nordic-forest", name: "北欧森林村", biome: "forest", houseStyle: "nordic", terrain: "lake", extras: ["boardwalk", "campfire"], shape: "round" },
  { id: "steam-works", name: "蒸汽工坊镇", biome: "meadow", houseStyle: "steampunk", terrain: "plain", extras: ["gearTower", "airship"], shape: "round" },
  { id: "fairy-garden", name: "童话花园", biome: "meadow", houseStyle: "mushroom", terrain: "hills", extras: ["flowerfield", "windmill"], shape: "clover" },
  { id: "snow-town", name: "雪原小镇", biome: "snow", houseStyle: "nordic", terrain: "plain", extras: ["snowman", "hotspring"], shape: "round" },
  { id: "jiangnan-water-town", name: "江南水乡", biome: "jiangnan", houseStyle: "chinese", terrain: "lake", extras: ["archBridge", "pavilion", "redLanterns"], shape: "round" },
  { id: "guofeng-hill-town", name: "国风山城", biome: "autumn", houseStyle: "chinese", terrain: "hills", extras: ["pagoda", "moonGate", "redLanterns"], shape: "oval" },
  { id: "frontier-outpost", name: "工业前哨", biome: "highland", houseStyle: "outpost", terrain: "cliffs", extras: ["relayTower", "conveyor", "airship"], shape: "round" },
  { id: "neon-city", name: "霓虹都市", biome: "city", houseStyle: "cyberpunk", terrain: "plain", extras: ["neonSigns", "holoTower", "airship"], shape: "round" },
  { id: "medieval-town", name: "中世纪城镇", biome: "meadow", houseStyle: "medieval", terrain: "hills", extras: ["castleTower", "bannerPoles", "windmill"], shape: "round" },
  { id: "polar-station", name: "极地研究站", biome: "snow", houseStyle: "research", terrain: "cliffs", extras: ["radarDish", "weatherStation", "relayTower"], shape: "oval" },
];
export const PRESET_BY_ID = new Map(PRESETS.map((p) => [p.id, p]));

/**
 * The island's outline (terrain.js SILHOUETTES): a preset's own (designed with its plan), else the first
 * preset of the island's house style, else round. An older blueprint's plan.shape still wins.
 */
export function shapeOfStyle(style) {
  if (!style) return "round";
  const own = style.preset ? PRESET_BY_ID.get(style.preset)?.shape : null;
  if (own) return own;
  return PRESETS.find((p) => p.houseStyle === style.houseStyle)?.shape ?? "round";
}

/** Extras that suit each biome (defaults pick from these). */
const BIOME_EXTRAS = {
  meadow: ["windmill", "flowerfield", "balloon"],
  forest: ["campfire", "boardwalk", "windmill", "castleTower"],
  sakura: ["torii", "stoneLantern", "sakura"],
  autumn: ["windmill", "balloon", "campfire"],
  tropical: ["sailboat", "lighthouse", "balloon"],
  snow: ["snowman", "hotspring", "campfire", "radarDish", "weatherStation"],
  oasis: ["balloon", "campfire", "flowerfield"],
  jiangnan: ["archBridge", "pavilion", "redLanterns", "pagoda"],
  highland: ["relayTower", "conveyor", "campfire", "radarDish"],
  city: ["neonSigns", "holoTower", "airship"],
};
/** House styles that suit each biome, best first (defaults prefer these). */
const BIOME_HOUSES = {
  meadow: ["cottage", "mushroom", "steampunk", "nordic", "outpost", "medieval"],
  forest: ["nordic", "cottage", "mushroom", "medieval"],
  sakura: ["wafu", "cottage"],
  autumn: ["cottage", "nordic", "wafu", "steampunk", "chinese", "medieval"],
  tropical: ["mediterranean", "cottage"],
  snow: ["nordic", "cottage", "research"],
  oasis: ["mediterranean", "steampunk"],
  jiangnan: ["chinese"],
  highland: ["outpost", "nordic", "steampunk", "research"],
  city: ["cyberpunk", "research", "outpost"],
};
const DEFAULT_BIOMES = ["meadow", "forest", "sakura", "autumn", "tropical", "oasis", "jiangnan", "highland", "city"];
const TERRAIN_IDS = Object.keys(TERRAINS);

/**
 * Snow by default: a WSL island on the home planet. Once a plugin's planet claims it (docs/mod-api.md
 * 「多星球」), the planet tells it apart and it gets a look like any other island.
 */
export const snowyByDefault = (island) => Boolean(island?.wsl) && (island.planet == null || island.planet === "home");

/**
 * The look an island has until the player changes it: picked from hash(island id), so it never
 * changes between openings. WSL islands on the home planet are snowy. Not for the raft (it stays a raft).
 */
export function defaultStyle(island) {
  const id = String(island?.id ?? "");
  const h = hashString(id);
  // highest score wins (rendezvous hashing): a new option added to a list takes over only the islands
  // whose score for it is the highest, every other island keeps its look
  const mix = (x) => { x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); return (x ^ (x >>> 16)) >>> 0; };
  const ranked = (list, salt) => list.map((x) => [mix(hashString(`${id}|${salt}|${x}`)), x]).sort((p, q) => q[0] - p[0]).map((e) => e[1]);
  const biome = snowyByDefault(island) ? "snow" : ranked(DEFAULT_BIOMES, "biome")[0];
  const houseStyle = ranked(BIOME_HOUSES[biome], "house")[0];
  const terrain = ranked(TERRAIN_IDS, "terrain")[0];
  const palette = (h >>> 12) % PALETTES[houseStyle].length;
  const pool = ranked(BIOME_EXTRAS[biome], "extras");
  const extras = (h >>> 20) % 3 === 0 ? pool.slice(0, 2) : pool.slice(0, 1);
  return { preset: null, biome, houseStyle, terrain, palette, extras, custom: false };
}

const ok = (table, v) => typeof v === "string" && Object.prototype.hasOwnProperty.call(table, v);

/**
 * Default look + the player's changes. An override may name a preset (its dimensions apply first,
 * then the override's own fields) and may be partial; unknown values are ignored.
 */
export function resolveStyle(island, override) {
  const base = defaultStyle(island);
  if (!override || typeof override !== "object" || !Object.keys(override).length) return base;
  const out = { ...base, custom: true };
  const preset = typeof override.preset === "string" ? PRESET_BY_ID.get(override.preset) : null;
  if (preset) {
    out.preset = preset.id;
    out.biome = preset.biome;
    out.houseStyle = preset.houseStyle;
    out.terrain = preset.terrain;
    out.extras = [...preset.extras];
  }
  if (ok(BIOMES, override.biome)) out.biome = override.biome;
  if (ok(HOUSE_STYLES, override.houseStyle)) out.houseStyle = override.houseStyle;
  if (ok(TERRAINS, override.terrain)) out.terrain = override.terrain;
  if (Array.isArray(override.extras)) out.extras = override.extras.filter((x) => ok(EXTRAS, x)).slice(0, 6);
  const pals = PALETTES[out.houseStyle];
  out.palette = Number.isInteger(override.palette) && override.palette >= 0 ? override.palette % pals.length : out.palette % pals.length;
  // a preset applied and then changed by hand is no longer that preset
  if (preset && (override.biome || override.houseStyle || override.terrain || override.extras)) {
    const same = out.biome === preset.biome && out.houseStyle === preset.houseStyle && out.terrain === preset.terrain;
    if (!same) out.preset = null;
  }
  return out;
}

/** The colours of a resolved style. */
/** The style's palette; an index past its last one wraps (a default drawn for another style's count, a switched style). */
export const paletteOf = (style) => {
  const list = PALETTES[style.houseStyle];
  if (!list?.length) return PALETTES.cottage[0];
  const i = Number.isInteger(style.palette) ? style.palette : 0;
  return list[((i % list.length) + list.length) % list.length];
};

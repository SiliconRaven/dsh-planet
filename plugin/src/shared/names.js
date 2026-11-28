/**
 * The planet's default resident names: common everyday Eastern and Western names.
 * Players can also upload their own custom name list in Settings.
 * Every default name is unique across both groups.
 */
const EASTERN = [
  // Common Chinese names
  "林深", "苏晴", "陆禾", "沈宁", "顾安", "叶青", "程远", "周明", "许诺", "江宁",
  "宋禾", "唐宁", "白羽", "夏朗", "秋实", "冬青", "陈默", "赵宁", "孙朗", "杨禾",
  "吴悠", "郑阳", "何安", "高远", "梁晨", "谢宁", "韩羽", "冯晨", "于飞", "董明",
  "萧然", "曹溪", "袁野", "纪岚", "傅清", "曾晴", "彭远", "吕宁", "卢溪", "蒋明",
  "蔡青", "贾言", "丁禾", "魏岚", "薛朗", "叶舟", "余温", "杜若", "戴明", "钟鸣",
  "汪宁", "田野", "任远", "姜禾", "范宁", "方舟", "石朗", "姚远", "谭青", "廖明",
  "邹晴", "熊安", "邱朗", "秦川", "孟夏", "万晴", "段朗", "尹溪", "严明", "乔木",
  "安宁", "知秋",
  // Common East Asian given names (transliterated)
  "晴翔", "阳菜", "悠真", "美咲", "健太", "花音", "翔太", "诗织", "莲太", "夏美",
  "明里", "真琴", "苍太", "凛音", "芽衣", "葵衣", "光希", "千夏", "智允", "敏俊",
  "书妍", "秀雅", "道贤", "河允", "智勋", "宥真", "承佑", "泰贤",
];

const WESTERN = [
  // Common Western female given names
  "艾丽丝", "艾玛", "奥利维亚", "索菲亚", "夏洛特", "阿米莉亚", "米娅", "哈珀", "伊芙琳", "克洛伊",
  "艾拉", "格蕾丝", "莉莉", "佐伊", "汉娜", "诺拉", "露西", "安娜", "克拉拉", "伊娃",
  "艾琳", "海伦", "莎拉", "劳拉", "瑞秋", "艾米", "梅根", "凯特", "莫莉", "朱莉",
  "苏菲", "玛雅", "莱拉", "妮娜", "维拉", "奥黛丽", "塞西莉亚", "碧翠丝", "戴安娜", "菲奥娜",
  "珍妮", "琳达", "温迪", "罗斯", "维奥莱特", "艾薇", "露比", "黛西", "波比", "艾莉",
  // Common Western male given names
  "利亚姆", "诺亚", "奥利弗", "卢卡斯", "里奥", "亨利", "西奥", "杰克", "伊桑", "欧文",
  "亚历克斯", "丹尼尔", "塞缪尔", "大卫", "卢克", "马修", "内森", "瑞安", "迪伦", "卡莱布",
  "亚当", "马克", "保罗", "彼得", "科林", "托马斯", "菲利普", "马丁", "亚瑟", "奥斯卡",
  "菲利克斯", "马克斯", "雨果", "米洛", "托比", "山姆", "本杰明", "查理", "乔治", "路易斯",
  "朱利安", "塞巴斯蒂安", "加布里埃尔", "拉斐尔", "马可", "马泰奥", "尼古拉斯", "维克托", "埃里克", "卡尔",
];

const tag = (list, group) => list.map((name) => ({ name, group }));

/** Every default name with its group ('东方' | '西方'). */
export const DEFAULT_NAMES = [...tag(EASTERN, "东方"), ...tag(WESTERN, "西方")];

/** Flat default name pool used when no custom list is uploaded. */
export const DEFAULT_NAME_POOL = DEFAULT_NAMES.map((x) => x.name);

const BY_NAME = new Map(DEFAULT_NAMES.map((s) => [s.name, s]));

/** Ordinal suffix for later rounds once every name is taken: 艾丽丝二世, 艾丽丝三世 … */
const CN = ["", "", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
export const roundSuffix = (r) => (r <= 1 ? "" : `${CN[r] ?? String(r)}世`);

export const NAME_MAX = 12;
export const NAME_POOL_MAX = 2000;

/** Trimmed name, or an error message in Chinese. */
export function checkName(raw) {
  const name = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
  if (!name || [...name].length > NAME_MAX) return { ok: false, error: `名字要 1–${NAME_MAX} 个字` };
  return { ok: true, name };
}

/** Clean, validate, deduplicate and cap an array of candidate names. */
export function normalizeNamePool(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const item of list) {
    const raw = typeof item === "string" ? item : item && typeof item.name === "string" ? item.name : "";
    const c = checkName(raw);
    if (!c.ok || seen.has(c.name)) continue;
    seen.add(c.name);
    out.push(c.name);
    if (out.length >= NAME_POOL_MAX) break;
  }
  return out;
}

const stripQuotes = (s) => {
  const t = s.trim();
  if (t.length >= 2 && ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")))) {
    return t.slice(1, -1).trim();
  }
  return t;
};

/**
 * Parse an uploaded name list file (.txt / .csv / .json).
 * - JSON: string[] or { names: string[] } or Array<{ name: string }>
 * - Plain text / CSV: one name per line, or separated by commas / semicolons / tabs; lines starting with # or // are ignored.
 */
export function parseNameList(rawText) {
  if (typeof rawText !== "string") return { ok: false, error: "读不到文件内容" };
  const text = rawText.replace(/^\uFEFF/, "").trim();
  if (!text) return { ok: false, error: "文件是空的" };

  let candidates = [];
  if (text.startsWith("[") || text.startsWith("{")) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { ok: false, error: "JSON 格式不正确" };
    }
    const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.names) ? parsed.names : null;
    if (!arr) return { ok: false, error: "JSON 需要是名字数组，例如 [\"林深\", \"艾丽丝\"]" };
    candidates = arr.map((item) => (typeof item === "string" ? item : item && typeof item.name === "string" ? item.name : ""));
  } else {
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//")) continue;
      for (const part of trimmed.split(/[,，;；、\t]+/)) {
        const cleaned = stripQuotes(part);
        if (cleaned) candidates.push(cleaned);
      }
    }
  }

  const names = [];
  const seen = new Set();
  let skipped = 0;
  let truncated = false;
  for (const cand of candidates) {
    const c = checkName(cand);
    if (!c.ok || seen.has(c.name)) {
      skipped++;
      continue;
    }
    if (names.length >= NAME_POOL_MAX) {
      truncated = true;
      skipped++;
      continue;
    }
    seen.add(c.name);
    names.push(c.name);
  }
  if (!names.length) return { ok: false, error: `没找到可用名字（每行一个，每个 1–${NAME_MAX} 个字）` };
  return { ok: true, names, skipped, truncated };
}

/** Where a name came from (custom list or built-in Eastern/Western pool), or null if manually renamed. */
export function nameInfo(name, customPool = null) {
  if (typeof name !== "string" || !name) return null;
  const base = name.replace(/[二三四五六七八九十\d]+世$/, "");
  if (Array.isArray(customPool) && customPool.length) {
    if (customPool.includes(name)) return { name, source: "custom", group: "自定义名单" };
    if (base !== name && customPool.includes(base)) return { name: base, source: "custom", group: "自定义名单" };
  }
  const found = BY_NAME.get(name) ?? BY_NAME.get(base) ?? null;
  return found ? { name: found.name, source: "builtin", group: found.group } : null;
}

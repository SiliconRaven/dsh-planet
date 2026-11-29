# 蓝图格式

代码：校验在 `lib/host-blueprints.js`（`normalizeBlueprint`、`BLUEPRINT_TOOL_KNOBS`），场景怎么读在
`src/scene/blueprint.js` 和 `src/scene/islands.js` 的 `readBlueprint`。

蓝图是一个 JSON 对象，描述**规则**，不描述坐标。规划器拿着它重新排整座岛，每一级都排一次。

## 校验规则

- **未知字段、类型不对、非有限数、超大**都会被拒绝（整个提交失败，看 `errors`）。
- 旧字段（`style`、`plan.kind/turn/density/plaza`、`fillers.max`、`placements[].scale`）超出范围时被**夹回范围**，
  在 `warnings` 里说明。v2 配方字段（`plan.zones`、`skyline`、`green`、`anchors`、`stages`、`vignettes`）
  超出范围**直接报错**。
- 名字不在目录里（风格、地貌、自带建筑……）会被忽略并写进 `warnings`。`anchors`、`plan.zones.*.pool`、
  `vignettes`、`replace.infra / works` 里不认识的模型或资产 ID **报错**；`landmark`、`replace.houses / fillers`、
  `placements` 里不认识的只给警告并忽略——所以提交后一定读 `warnings`。
- `v` 必填：`1` 或 `2`。v1 只认基础字段（下表前半）；用 `anchors` 等配方字段必须 `v: 2`。
  大小：v1 不超过 8 KiB，v2 不超过 256 KiB（UTF-8）。
- `planet_island_apply` 提交的是**完整蓝图**，会整个替换草稿里的那份。只想改一项时，先用
  `planet_draft_status`（有草稿）或 `planet_island_get`（没草稿）拿到现在的蓝图，改完整份再交。

## 字段一览

| 字段 | 类型与范围 | 作用 |
| --- | --- | --- |
| `v` | `1` 或 `2` | 版本 |
| `note` | 字符串，≤ 200 字符 | 这一版的说明 |
| `style.houseStyle` | 目录 `styles` 里的 ID | 房屋风格（cottage、medieval、outpost、steampunk、cyberpunk、research、mushroom……） |
| `style.biome` | 目录 `biomes` | 地貌（meadow、forest、autumn、snow、tropical、highland、city……） |
| `style.terrain` | `plain`、`hills`、`cliffs`、`lake`、`archipelago` | 地形 |
| `style.palette` | 整数 0–7 | 配色编号；超过该风格的配色数时循环取 |
| `style.extras` | 目录 `extras` 里的 ID，最多 6 个 | 主题装饰（windmill、lighthouse、airship、castleTower……） |
| `style.ground`（v2） | `auto`、`grass`、`asphalt`、`concrete`、`cobble`、`flagstone`、`brick`、`dirt`、`gravel`、`cinder` | 解耦地面材质（不再和 `houseStyle`/`biome` 绑定） |
| `style.roadMarkings`（v2） | `auto`、`none`、`dashed`、`neon`、`cobble`、`brick` | 解耦道路标线（`dashed` 画现代白虚线无霓虹条，`none` 纯路面） |
| `style.lampStyle`（v2） | `auto`、`none`、`modern` 或任意风格 ID | 解耦路灯（`modern` 现代暖白 LED 钢杆路灯，`none` 隐藏路灯） |
| `style.leisureStyle`（v2） | `auto`、`none` 或任意风格 ID | 解耦休闲设施（`none` 隐藏，或借用其他风格的休闲设施） |
| `plan.kind` | `grid`、`ringGrid`、`axis`、`square`、`harbor`、`organic` | 规划方式（见下） |
| `plan.turn` | 度，−180 到 180 | 主轴从码头方向转开多少（`harbor` 和非蒸汽的 `organic` 没有主轴） |
| `plan.density` | 0–1 | 剩下的地块里盖风格建筑的比例（替代按等级递增的比例） |
| `plan.plaza` | `small`、`normal`、`big` | 广场 ×0.8 / ×1 / ×1.3 |
| `plan.shape` | `auto`、七种轮廓或自定义对象 | 岛的轮廓，见 `shape` |
| `plan.zones`（v2） | 见下 | 分区比例、模型池、层数 |
| `plan.skyline`（v2） | `{ curve, max }` | 天际线 |
| `plan.green`（v2） | 0–0.3 | 绿地留白比例 |
| `fillers.only` / `fillers.exclude` | 本风格自带建筑 ID 数组 | 只用 / 不用哪些自带建筑 |
| `fillers.max` | 整数 0–40 | 自带建筑数量上限 |
| `leisure.only` / `leisure.exclude` | 本风格休闲设施 ID 数组 | 只用 / 不用哪些休闲设施 |
| `coast` | `seawall`、`embankment`、`rocks`、`pier`、`beach`、`ironDock`、`moss` | 海岸样式 |
| `landmark` | 自带建筑、装饰、升级设施 ID 或资产 ID | 等于 `{ model, at: "plaza.center" }` 的锚点简写 |
| `growth` | `style`（默认）、`preset`、`homes` | 升级时怎么长 |
| `anchors`（v2） | 数组，≤ 64 项 | 把模型放在语义位置 |
| `stages`（v2） | 对象，键 `"1"`–`"6"` | 各级的解锁、密度、层数 |
| `vignettes`（v2） | 数组，≤ 32 项 | 自定义成组小场景 |
| `replace`（v2） | `{ houses, fillers, infra, works }` | 用模型替换住宅（支持数组池与按层映射）和各类建筑 |
| `terrain.zoneGround`（v2） | `{ [zone]: ground }` | 按分区覆写地面材质（例如核心区水泥、滨海石板、绿地草地） |
| `qualityProfile`（v2） | `default`、`denseCity` | 质检档位：`denseCity` 放宽超高都市天际线与间距提醒阈值 |
| `placements`（v2，旧） | 数组 | 绝对坐标摆放，不推荐 |
| `remove`（v2，旧） | 地块键数组，≤ 200 项 | 隐藏自动生成的地块，旧建造模式留下的，AI 一般用不上 |

### style（含 v2 解耦视觉覆写）

改了 `style` 里的房屋风格、地貌、地形或主题装饰，这座岛就不再算某个内置预设；没写 `plan.shape` 时轮廓改用
「同一房屋风格的第一个内置预设」的轮廓（没有就是 `round`）。**只改配色不算**：岛还是原来的预设，轮廓、规划都不变。
配色只认编号，不认颜色值。

v2 支持用 `ground`、`roadMarkings`、`lampStyle`、`leisureStyle` 把现代都市/写实材质与风格彻底解耦，例如想要现代上海风格但不要赛博粉蓝霓虹：

```json
"style": {
  "houseStyle": "cyberpunk",
  "biome": "city",
  "ground": "asphalt",
  "roadMarkings": "dashed",
  "lampStyle": "modern",
  "leisureStyle": "none"
}
```

### plan.kind：六种规划

| kind | 默认用它的风格 | 样子 |
| --- | --- | --- |
| `grid` | research、outpost | 沿主轴（码头 → 对岸）的方格街，地块正面朝街、背靠背两排 |
| `ringGrid` | cyberpunk | 方格加一圈贴着滨海带的环路，内部街区宽敞 |
| `axis` | 新中式、和风 | 从码头经广场到尽头地标的中轴，两侧对称成对的地块和巷子 |
| `square` | medieval、cottage | 中心集市广场，街道从广场放射出去，大岛加环路 |
| `harbor` | 白墙蓝顶、木屋两种港湾风格（ID 见目录 `styles`） | 沿海岸一排排面朝海的台地，水边一条步道 |
| `organic` | mushroom、steampunk | 围着大树成簇；蒸汽工坊是一条横穿全岛的铁路 |

任何风格都能用任何 kind。但中世纪、前哨、蒸汽三种风格一旦写了 `plan.kind`，就不再走街区模板（见 `presets`）。

### plan.zones、plan.skyline、plan.green（v2）

```json
"plan": {
  "kind": "ringGrid",
  "zones": {
    "core":        { "share": 0.25, "floors": [4, 9], "pool": [
      { "model": "asset-…", "weight": 2, "max": 3 },
      "haloSpire"
    ] },
    "commercial":  { "share": 0.35, "floors": [2, 6] },
    "residential": { "share": 0.25 },
    "waterfront":  { "share": 0.10 },
    "green":       { "share": 0.05 }
  },
  "skyline": { "curve": "center", "max": 9 },
  "green": 0.05
}
```

- 分区键只能是 `core`（核心区）、`commercial`（商业区）、`residential`（住宅区）、`waterfront`（滨海区）、
  `green`（绿地）。每项可选 `share`（0–1）、`pool`（≤ 32 项）、`floors`（`[min, max]`，整数 1–12）。
- `pool` 里每一项既可以是模型/资产 ID 字符串，也可以是带权重和数量上限的对象
  `{ "model": "<ID>", "weight": 0.1–10, "max": 1–40 }`（`weight` 默认 1，`max` 限制该模型在本分区最多出现几次）。
  池里有多个模型时，规划器会自动避免相邻地块连续出现同一栋楼，并按 `weight` 和 `max` 均衡分配。
- 分区怎么分：先把靠海一圈分给滨海区，其余地块按离中心远近排，最近的给核心区，再商业区，再住宅区，
  比例按 `core : commercial : residential`。绿地集中成 1–3 块口袋公园，放在主干道路口或街区角上。
  分区不看等级和住宅数，升级不会重新分。没写的分区用风格的默认比例（见 `presets`）。
- `pool` 写了以后，这个分区的风格建筑从池里挑（按每层 57.6 mm 贴近天际线）；池里的自制模型会缩到地块大小（不放大）。
  写模型池前先在 `planet_island_map` 里查看该分区的实际地块尺寸（mm）。
  核心区或商业区写了池，赛博朋克就不在那里盖它自带的城市楼。
- `skyline.curve`：`center` 中心高四周低（默认）、`flat` 平、`edge` 边缘高、`wave` 起伏；`max` 整数 1–16 层。
- `green`（0–0.3）等于给 `zones.green.share` 定死一个值。
- `plan.zones`、`skyline`、`green` 只在规划器 2.0 里起作用；写 `zones` 会让模板风格改走规划器 2.0，
  而 `skyline`、`green` 在模板风格上不起作用。

### anchors（v2）：语义锚点

```json
"anchors": [
  { "model": "asset-…", "at": "plaza.center" },
  { "model": "clockTower", "at": "plaza.ring", "count": 2, "minLevel": 4, "face": "plaza" },
  { "model": "asset-…", "at": "coast.tip", "face": "sea", "minLevel": 3 }
]
```

| 字段 | 范围 | 说明 |
| --- | --- | --- |
| `model`（必填） | 自带建筑、休闲设施、装饰、升级设施 ID，或资产 ID | 放什么 |
| `at`（必填） | 见下表 | 放哪类位置 |
| `minLevel` | 整数 1–6 | 到这一级才出现（位置在 1 级就先占好） |
| `face` | `plaza`、`sea`、`road` | 朝广场、朝海、朝最近的路 |
| `count` | 整数 1–12 | 放几个；位置不够时少放 |

| `at` | 位置 |
| --- | --- |
| `plaza.center` | 广场正中（会替掉广场的旗杆或喷泉） |
| `plaza.ring` | 广场四周一圈 |
| `core` / `commercial` / `residential` / `waterfront` | 该分区里离中心最近的空地块 |
| `coast.tip` | 海岸伸得最远的地方（避开码头附近），岬角尖上 |
| `dock.side` | 码头两侧 |
| `road.main` | 主干道两旁 |

`planet_island_map` 列出这座岛上每种 `at` 的实际坐标。如果某规划（例如 `ringGrid`）的 `waterfront` 或某个分区没有可用地块，地图会在对应行标注「(无可用地块，请勿放锚点)」，此时不要往该分区放置锚点。自制模型做锚点时太大会被等比缩小：广场中心最大跨度
`min(160, 0.46 × 岛最远海岸)` 毫米，滨海三类 `min(240, 0.64 × …)`，其余 `min(115, 0.32 × …)`。

### stages（v2）：各级规则

```json
"stages": {
  "2": { "unlock": ["residential"], "density": 0.3 },
  "3": { "unlock": ["commercial", "night_market"], "floors": 3 },
  "5": { "unlock": ["core", "clockTower"], "density": 0.8, "floors": 8 }
}
```

- 键只能是 `"1"` 到 `"6"`，只写要调整的等级。每级可选 `unlock`（≤ 32 项）、`density`（0–1）、`floors`（1–16）。
- `unlock` 能写：分区名、12 种升级设施（`windmill clockTower tallTower lighthouse crane fountain well garden
  lamp pen campfire stall`）、内置微簇（`night_market transit_shelter neon_plaza cafe_terrace book_corner
  harbor_crane tea_pavilion canal_pier lantern_courtyard wafu_tea_bench wafu_lantern_shrine wafu_canal_dock`）
  或本蓝图 `vignettes[].id`。
- 写进 unlock 的东西在那一级之前不出现；升级设施最早也只能在它的默认等级出现（见 `growth`）。

### vignettes（v2）：自定义微簇

```json
"vignettes": [
  { "id": "harbor-stalls", "zone": "waterfront", "minLevel": 2,
    "parts": [ { "model": "asset-…", "dx": -14, "dz": 0 }, { "model": "asset-…", "dx": 12, "dz": 4, "yaw": 1.57 } ] }
]
```

`id` 1–64 个字母、数字、`_`、`-`，不能重复；`zone` 必填；`parts` 1–16 个，`dx`、`dz` 是相对中心的模型毫米，
限 −30 到 30（整组约 60×60 毫米）；`yaw` 弧度。每个微簇在它的分区里放一处。`growth: "homes"` 时不放。
部件是小物件：每个部件最长边超过 30 毫米会等比缩到 30 毫米。部件要用资产、自带建筑或休闲设施；
升级设施和装饰的 ID 能通过校验，但作部件时画不出来。

### replace（v2）

```json
"replace": {
  "houses": {
    "2": ["asset-low-a", "asset-low-b"],
    "3+": ["asset-tall-a", "asset-tall-b"]
  },
  "fillers": { "guildhall": "asset-…" },
  "infra": { "windmill": "asset-…", "lamp": "asset-…" },
  "works": { "library": "asset-…" }
}
```

- `houses` 支持三种写法：
  1. 单个资产 ID 字符串（全部住宅共用）；
  2. **模型池数组** `["asset-a", "asset-b"]`（1–8 个资产 ID，多栋住宅按序号自动轮换，避免千篇一律）；
  3. **按层数映射的对象**，键支持 `"1"`–`"9"`、`"1+"`–`"9+"` 和 `"default"`，每个值既可以是单个 ID 也可以是 1–8 个 ID 的数组池。
  匹配顺序：精确层数（如 `"2"`）→ 不大于该层数的最大 `"K+"`（如 `"3+"` 匹配 3 层和 4 层）→ `"default"` → 都不匹配时保留风格自带住宅（省略 `"1"` 和 `"default"` 时，1 级营地仍显示自带帐篷）。
- `fillers` 的键是本风格自带建筑 ID，值为资产 ID。`infra` 的键是 12 种升级设施，
  `works` 的键是 `yard engine library observatory radioHut guild`，值可以是自带模型或资产 ID。
- `replace.houses` 在每栋住宅地块里放**一份完整模型**（不会按楼层叠放），等比缩放到该住宅的占地内且不放大；
  `replace.fillers` 同样等比缩放到原自带建筑的占地里。

### 分区地面（`terrain.zoneGround`）与都市质检档位（`qualityProfile`）

```json
"terrain": {
  "zoneGround": { "core": "concrete", "commercial": "asphalt", "waterfront": "flagstone", "green": "grass" }
},
"qualityProfile": "denseCity"
```

- `terrain.zoneGround` 可以按分区（`core`、`commercial`、`residential`、`waterfront`、`green`、`plaza`、`all`）覆写地面材质（同 `style.ground` 列表）。
- 高密都市岛可加 `"qualityProfile": "denseCity"`，配合 `planet_island_apply({ key, blueprint, dryRun: true })` 零额度试跑看 `errors`/`warnings` 和 `mapDiff`。

### growth

- `style`（默认）：跟着风格长，见 `growth`。
- `preset`：只长这份蓝图里出现过的自带建筑、休闲设施和解锁物，不冒出别的种类。
- `homes`：只有住宅随对话数增加；不再自动加自带建筑、休闲设施、升级设施和微簇；锚点、摆放、地标照旧。

### placements（旧，不推荐）

每项只填 `asset` 或 `builtin` 之一，必填 `x`、`z`（星球单位，0.001 = 1 模型毫米）、`yaw`（弧度）、
`scale`（0.1–10），可选 `y`、`minLevel`。离岛心超过 `0.3 × size`（名义半径的 1.5 倍）会被拉回边界。
坐标不随等级和换岛自动调整，规划器只能绕着它排，容易压路、挡门。用 `anchors` 代替。

## 小例子

把一座岛改成环路方格的霓虹城，6 级时中心有一座自制尖塔：

```json
{
  "v": 2,
  "style": { "houseStyle": "cyberpunk", "biome": "city" },
  "plan": { "kind": "ringGrid", "shape": "round", "skyline": { "curve": "center", "max": 9 } },
  "anchors": [ { "model": "asset-…", "at": "plaza.center", "minLevel": 6 } ],
  "stages": { "3": { "unlock": ["night_market"] } },
  "coast": "seawall",
  "note": "霓虹城：环路方格，6 级中心尖塔"
}
```

保留中世纪的街区模板，只换海岸、广场和一个升级设施：

```json
{ "v": 2, "plan": { "plaza": "big", "turn": 30 }, "coast": "embankment",
  "replace": { "infra": { "windmill": "asset-…" } }, "note": "大广场，石砌岸" }
```

## 草稿、版本、预设、分享包

**草稿**：AI 的每次写入（`planet_island_apply`、`planet_preset_apply`、`planet_island_undo`、
`planet_island_restore`、`planet_draft_place/remove`）都成为草稿的一步，返回累计步号 `step`、改动的顶层字段
`changed`、`warnings` 和质量检查。每座岛同时只有一份草稿，最多保留最近 200 步。没有草稿时，第一步从正式蓝图开始。
星球客户端约每 3 秒拉一次草稿，玩家看着预览点「采用」或「丢弃」。采用后写成正式的新版本，说明是
「采用草稿：最后一步的 note」。`planet_draft_status` 能看到最近一次是采用还是丢弃。

**版本**：每座岛保留最近 50 个正式版本。`planet_island_undo` 把上一版放进草稿（上一版是空的就预览默认岛），
`planet_island_restore({ key, rev })` 把指定版本放进草稿；玩家采用后才恢复。

**预设**：玩家自己的预设，最多 100 个，名字 1–40 个字符，同名保存会覆盖并保留 ID。
- `planet_preset_save({ name, key })` 存某座岛的当前正式蓝图，或 `({ name, blueprint })` 直接给蓝图，二选一；
  `icon` 可填一个内置预设 ID 作图标。预设一律存成 v2，不带 `note`。从岛存时记下原岛和它的半径。
- `planet_preset_apply({ key, preset })` 套用进草稿：岛上原有的 `placements`、`remove`、`replace`、`growth`、
  `anchors`、`stages`、`vignettes` 全部去掉，其余顶层字段由预设里有的那几项**整项替换**（预设没写的项保留岛上的）。
  套到别的岛时 `placements` 按两岛半径之比缩放，超出的略过，`remove` 丢弃。
- `planet_presets()` 只列玩家的预设；内置的 12 个预设由客户端管理。

**分享包**：`planet_bundle_export({ path, presets, assets })` 把预设和模型写进一个新的本地 `.json`（目标文件
必须不存在），预设里引用的自制模型（地标、分区模型池、锚点、微簇、`replace`、摆放）会一起带上；整包最多 64 MiB。
`planet_bundle_import({ path })` 导入：同样内容的模型复用同一个 ID，预设重名时另存为「名字 (2)」。
导入只往库里加东西，要在岛上看到效果，再套用导入的预设。

---

> **进阶能力**：如果你需要手写街区模板（含分层地面 `surfaces`）、挖河架桥、合并/微调单个地块等进阶能力，请读 `planet_guide({ topic: "expert" })`。

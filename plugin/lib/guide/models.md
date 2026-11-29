# 做模型

代码：参数化建筑套件 `src/shared/parametricBuilding.js` / `lib/host-parametric.js`；导入校验 `lib/host-assets.js`、`lib/host-glb.js`；场景里怎么画 `src/scene/customAssets.js`、
`src/scene/blueprint.js`；比例表 `src/scene/scale.js`；内置套件 `src/scene/medieval-kit.js`、
`outpost-kit.js`、`steam-kit.js`。

## 推荐首选：参数化建筑套件（`kind: "building"`）

造住宅、商铺、写字楼、外滩洋楼或地标裙房时，**优先直接写参数化建筑 JSON**（同样用 `planet_asset_import` 导入，宿主会自动编译为标准积木模型），不用从零手算几十块砖的坐标：

```json
{
  "kind": "building",
  "floors": 3,
  "bays": 2,
  "footprint": [70, 50],
  "facade": "brick",
  "bands": "red",
  "door": "stone-arch",
  "windows": "framed",
  "roof": "gable",
  "dormer": true,
  "awning": false,
  "podium": false,
  "palette": "haipai",
  "seed": 1,
  "parts": []
}
```

### 两个超能力

1. **零几何翻车保证**：自动贴地（`minY = 0`）、居中（正面 `+Z`）、所有檐口/线脚/窗框/阳台与墙体紧密相连（0 悬空警告）、自动带 **≥ 45 mm 人尺度可开合真门**（`door` 元数据）、四面夜景亮窗（`mat: "window"`）与清晰建筑折角描边（`lines: true`）。
2. **成套住宅群 + 自由混搭**：只改 `seed: 1, 2, 3, 4` 就能快速产出同一风格但细节/亮灯/明暗微调各异的 3–4 栋楼，直接放进 `replace.houses` 数组池（`["asset-a", "asset-b", "asset-c"]`）；也可以在 `parts: [...]` 里**直接叠加手写积木块**（例如顶层圆顶、招牌、钟楼尖顶），省去 90% 重复墙体工作！

### 完整字段与枚举

| 字段 | 可选值 / 范围 | 说明 |
| --- | --- | --- |
| `kind` | `"building"`（必填） | 启用参数化建筑编译器 |
| `floors` | 整数 1–12 | 层数（每层按小人尺度自动计算） |
| `bays` | 整数 1–6（可省） | 正面开间数；省略时按 `footprint` 与 `seed` 自动选 |
| `footprint` | `[宽, 深]` mm（如 `[70, 50]`） | 基底占地，贴近 `planet_island_map` 报告的地块宽深 |
| `palette` | `haipai`、`bund`、`modern`、`jiangnan`、`wafu`、`european`、`nordic`、`cyber`、`industrial`，或自定义颜色对象 `{ wall?, wallAlt?, trim?, band?, roof?, accent?, door?, frame?, glass?, plinth? }` | 9 套精选配色（海派石库门、外滩古典、现代玻璃、江南白墙、和风、欧陆、北欧、赛博、工业），也可自定义 `#RRGGBB` 覆写 |
| `facade` | `brick`、`stone`、`plaster`、`glass`、`timber`、`concrete` | 立面材质与柱式/线脚细部 |
| `bands` | `none`、`red`、`stone`、`dark`、`gold`、`neon` | 层间腰线（`neon` 发光） |
| `door` | `stone-arch`、`wood`、`shopfront`、`modern-glass`、`double-dark`、`none` | 入口样式与可开合真门（`none` 不设门） |
| `windows` | `framed`、`ribbon`、`arched`、`lattice`、`balcony`、`curtain` | 窗户形式（自动布置在正面与侧面/背面） |
| `roof` | `gable`、`flat`、`hip`、`mansard`、`pagoda`、`dome`、`spire`、`setback` | 屋顶造型 |
| `dormer` / `awning` / `podium` | 布尔值（默认 `false`） | 屋顶老虎窗 / 底层雨棚 / 宽底层裙房 |
| `seed` | 整数 | 决定细部变化（明暗微调、亮窗位置、烟囱等） |
| `parts` | 标准积木块数组（可选） | 额外叠加在生成建筑上的自定义积木部件；每块可加 **`attach`** 自动贴合表面 |

### 混搭自定义 `parts` 自动吸附（`attach` + `anchors`）

在参数化建筑的 `parts` 里加钟面、穹顶、招牌、檐口装饰时，不用猜墙面或屋顶坐标——直接写 **`attach`**，编译器会自动贴合建筑外表面（并向内吃进 0.6 mm，保证 0 悬空警告），`pos` 里的对应轴变成微调偏移：

- `attach`: `"front"`（+Z 正面外墙）、`"back"`（-Z 背面）、`"left"`（-X 左侧）、`"right"`（+X 右侧）、`"roof"`（屋顶最高面）、`"eave"`（主墙檐口顶）、`"podium"`（底层裙房正面）。
- 导入或更新参数化建筑时，`planet_asset_import` / `planet_asset_update` 也会直接返回精确的 **`anchors`**（`frontZ`, `backZ`, `leftX`, `rightX`, `eaveY`, `roofTopY`, `podiumFrontZ`, `podiumTopY`, `doorTopY`），方便精调位置。

**外滩海关大楼（参数化主体 + `attach: "roof"` 钟塔 + `attach: "front"` 钟面）示例**：

```json
{
  "kind": "building",
  "floors": 4,
  "bays": 3,
  "footprint": [84, 56],
  "facade": "stone",
  "bands": "stone",
  "door": "stone-arch",
  "windows": "arched",
  "roof": "flat",
  "palette": "bund",
  "seed": 2,
  "parts": [
    { "shape": "box", "size": [22, 46, 22], "pos": [0, 0, 0], "attach": "roof", "color": "#c9bfa9" },
    { "shape": "cyl", "size": [12, 2, 12],  "pos": [0, 145, 0], "rot": [1.57, 0, 0], "attach": "front", "color": "#fff4d6", "mat": "glow" }
  ]
}
```

## 单位和比例

| 量 | 值 |
| --- | --- |
| 星球单位 | 0.001 = 1 模型毫米（mm）。岛的名义半径 = 0.2 × size，也就是 200 mm × size |
| 积木模型 | 直接用模型毫米 |
| GLB 模型 | glTF 的米 × 5 = 模型毫米（**1 米 = 5 mm**） |
| 小人身高 | 36 mm（默认角色包；角色包不同时在 24–70 mm 之间，目录里的 `personHeight` 是当前值，单位星球单位） |
| 一层楼 | 1.6 × 身高 = 57.6 mm |
| 门 | 至少 0.72 × 1.32 身高 = 26 × 47.5 mm |
| 窗台 | 0.62 × 身高（胸口高） |
| 栏杆、矮墙 | 0.55 × 身高（腰高） |
| 路灯 | 2.2 × 身高；树约 2.4 × 身高 |
| 人的身体半径 | 9 mm（留通道时按它算） |

**按小人做，不要按真实米做。** 星球上的小人是 Q 版的：按真实尺寸做的门
（2 米高）导入后只有 10 mm 高，比 36 mm 的小人矮一大截，看起来像玩具。内置建筑都按小人的比例做：

| 内置建筑 | 宽 × 深 × 高（mm） |
| --- | --- |
| 中世纪一层住宅 | 87 × 63 × 105 |
| 中世纪四层住宅 | 129 × 78 × 308 |
| 广场井 | 48 × 48 × 92 |
| 小礼拜堂 | 80 × 120 × 152 |
| 行会厅 | 121 × 88 × 218 |
| 尖塔大教堂 | 216 × 360 × 552 |
| 红砖货栈 | 110 × 70 × 140 |
| 有轨电车站亭 | 120 × 48 × 68 |
| 锯齿顶厂房 | 216 × 144 × 132 |
| 冷却塔 | 196 × 196 × 310 |

换成 GLB 的米：小人 7.2 m，门 5.2 × 9.5 m，一层楼 11.5 m。内置套件的做法可以照搬：先按方便的单位画，
整体放大 K 倍，人走的门按「真实毫米 ÷ K」给，放大后正好是门的大小。

## 朝向和原点

- +Y 朝上，**y = 0 是地面**；**正面（门、招牌、入口）朝 +Z**，规划器让 +Z 对着街。
- 地块以模型的 x/z 中心为准。GLB 导入后会自动把包围盒的 x/z 中心移到原点、底面移到 y = 0；
  积木模型**保留你写的原点**，所以要自己把它摆在 x/z 中心、底面贴着 y = 0。

## 积木 JSON

```json
{ "parts": [
  { "shape": "box",    "size": [36, 18, 14], "pos": [0, 9, 6],    "color": "#8a5a3a" },
  { "shape": "cyl",    "size": [2.5, 56, 2.5], "pos": [-17, 28, -10], "color": "#5a3e2a" },
  { "shape": "cyl",    "size": [2.5, 56, 2.5], "pos": [17, 28, -10],  "color": "#5a3e2a" },
  { "shape": "cyl",    "size": [2.5, 50, 2.5], "pos": [-17, 25, 12],  "color": "#5a3e2a" },
  { "shape": "cyl",    "size": [2.5, 50, 2.5], "pos": [17, 25, 12],   "color": "#5a3e2a" },
  { "shape": "box",    "size": [42, 3, 30], "pos": [0, 54, 1], "rot": [0.12, 0, 0], "color": "#c8423a" },
  { "shape": "sphere", "size": [5, 5, 5],   "pos": [0, 46, 12], "color": "#ffd27a", "mat": "glow" }
] }
```

一个按小人比例的小摊：台面到腰、棚顶高过头，约 42 × 30 × 56 mm，384 个三角形。适合做锚点
（`road.main`、`waterfront`）；当微簇部件用会被缩到 30 mm。

| 字段 | 说明 |
| --- | --- |
| `shape` | `box`、`cyl`、`cone`（尖朝上）、`sphere`，以及 3 种建筑专用体块：`wedge`（直角坡面/斜面棱柱，背面在 `-Z`、斜面从 `+Z,-Y` 升到 `-Z,+Y`，8 三角形）、`gable`（双坡人字屋顶棱柱，屋脊沿 Z 在 `x=0, y=+0.5`，8 三角形）、`arch`（带半圆拱洞的门洞/券廊块，适合拱门、外滩券廊与城门洞） |
| `size` | `[宽, 高, 深]`，正数，mm；圆柱、圆锥、球的宽和深是直径 |
| `pos` | 中心位置，mm，默认 `[0, 0, 0]` |
| `rot` | 弧度，XYZ 顺序的欧拉角，默认 `[0, 0, 0]` |
| `color` | `#RRGGBB`，默认白（单个模型合并进岛时最多保留 **24 组**独立颜色，可放心做精致多色立面） |
| `mat` | `toon`（默认，卡通明暗）、`glass`（干净玻璃，白天反光渐变、夜晚不发光，已修复旧版刺眼斜白条）、`window`（建筑窗户：白天是干净玻璃，夜晚在活跃岛上自动点亮暖光）、`glow`（全天按自身颜色发光，适合灯笼/霓虹招牌） |

积木模型顶层还支持两个可选增强字段（提升建筑质感与互动性）：
- `lines: true`：自动为建筑折角生成干净的细描边线（风格和内置精模一致）。
- `door: { pos: [x, y, z], w, h, color?, arch? }`：给住宅模型装一扇**会真实开合的门**（小人回家/出门时会推开门扇，`pos` 为门底中心 mm，`w`/`h` 至少 `26×48` mm，`arch: true` 为拱门）。

**双坡顶 + 拱廊 + 可开合门示例**：

```json
{
  "lines": true,
  "door": { "pos": [0, 0, 20.4], "w": 28, "h": 48, "color": "#5c3b24", "arch": true },
  "parts": [
    { "shape": "box",   "size": [56, 58, 40], "pos": [0, 29, 0],   "color": "#d9cfc1" },
    { "shape": "gable", "size": [60, 24, 44], "pos": [0, 70, 0],   "color": "#a84432" },
    { "shape": "arch",  "size": [34, 52, 6],  "pos": [0, 26, 20],  "color": "#b9ab99" },
    { "shape": "wedge", "size": [14, 8, 10],  "pos": [-20, 42, 23],"color": "#7b392b" },
    { "shape": "box",   "size": [14, 18, 1],  "pos": [18, 36, 20.3],"color": "#88c8ee", "mat": "window" }
  ]
}
```

- 1–2000 块，文件不超过 2 MiB。三角形按块算：box 12、wedge 8、gable 8、cyl 48、cone 24、sphere 168（`arch` 按拱洞段数计）。
- 需要自定义 2D 多边形（L 形楼、八角亭、折角裙房等 `extrude` 体块）时，请读 `planet_guide({ topic: "expert" })`。
- 建筑窗户优先用 `mat: "window"`（白天自然、夜里亮灯）；发光件 `glow` 只用在小面积的灯、招牌上，大片的 `glow` 在泛光下会糊成一片。
- 导入或更新积木模型时，宿主会自动返回 `bounds`（`min / max / center`）和静态几何 `warnings`：检查底面是否悬空（`minY > 2 mm`）或埋地（`minY < -4 mm`）、水平中心是否偏离原点、是否有悬空未支撑的部件。

## GLB

- glTF 2.0 的 `.glb`，最大 20 MiB，**资源必须内嵌**（不能引用外部文件）；不支持必需的 Draco / meshopt 压缩，
  导出时选未压缩网格。解码后的顶点数据不超过 128 MiB，节点层级不超过 256 层；可以用 GPU 实例。
- 星球只取几何、顶点色（`COLOR_0`）和材质的 `baseColorFactor`；**贴图和动画都丢掉**，全部按卡通明暗画，
  没有发光。要发光的窗和灯，用积木模型做。
- 放进岛的合并网格时（GLB 和积木都一样）颜色归并成最多 **24 组**，细节配色保留更完整。

## 三角形预算

| 范围 | 上限 | 超了会怎样 |
| --- | --- | --- |
| 单个模型（导入） | 20 万 | 拒绝导入 |
| 单个模型（画面） | 2 万以内原样画；2 万–6 万简化；超过 6 万 | 画成一个主色的方块 |
| 一座岛上**所有 AI 模型实例加权合计**（近看） | **12 万**（原始硬上限 18 万） | 同款模型第 1 份按 100%、第 2 份起按 50% 计费；超了从离岛心最远的实例开始不画，`warnings` 里说明 |
| 远看 | — | 每个 AI 模型都画成 12 个三角形的方块 |

「实例」按出现次数算：`replace.houses` 每栋住宅一份、模型池里的模型每用一次一份、`count: 4` 的锚点四份。
同款模型复用有半价优惠（第 2 份起只算 50%），例如 8 栋住宅复用同一款 5000 三角形的房子只占 `5000 + 7×2500 = 22,500`。
建议：会重复出现的模型 2000–6000 个三角形；只放一个的地标不超过 2 万。

## 模型放进岛以后多大

- **先看目标岛的真实地块尺寸**：在设计建筑模型之前，先调用 `planet_island_map({ key })`，每个分区行（`Z core / commercial / residential / waterfront`）都会列出该分区真实地块的宽高（mm）和范围。尽量让模型的宽深贴近目标分区地块尺寸，避免被缩小到 0.55 以下（缩小过度会让门洞比 36 mm 小人还矮）。
- **锚点**：自制模型太大时等比缩小（不放大），最大跨度——`plaza.center` 是 `min(160, 0.46 × 岛最远海岸)` mm，
  `waterfront` / `coast.tip` / `dock.side` 是 `min(240, 0.64 × …)`，其余是 `min(115, 0.32 × …)`。
  内置模型做锚点时按自己的大小画。
- **分区模型池**：缩到地块大小（不放大）。规划器按真实每层 57.6 mm 匹配 `floors`，具体地块宽高以 `planet_island_map` 报告为准（大多数风格约 70–100 × 55–75 mm）。
- **替换住宅**（`replace.houses`）：**每栋住宅地块只放一份完整模型**（不会按 `floors` 逐层叠放），等比缩放到该住宅的占地内且**不放大**（`k ≤ 1`），靠后墙对齐。
  支持单个资产 ID、1–8 个资产组成的模型池数组 `["asset-a", "asset-b"]`（多栋住宅自动轮换避免千篇一律），
  或按楼层映射 `{ "1": idA, "2": ["asset-b1", "asset-b2"], "3+": idC, "default": idD }`；
  **省略 `"1"` 和 `"default"` 时，1 级营地会保留风格自带的小帐篷/小屋**，不会把高楼塞进 1 级营地。**替换自带建筑**：缩进原来那栋的占地。
- **天际线与间距**：自制建筑的最高高度不要超过岛半径的 `1.35` 倍（`planet_island_map` 顶部与 `modelSummary` 会报告 `maxHeightRatio`），超过 `120 mm` 的高楼之间应留足水平间距避免贴面遮挡。
- **微簇部件**：最长边超过 30 mm 的缩到 30 mm，所以微簇只适合小摊、长椅、灯、箱子这类小东西。
- 应用草稿后，查看 `planet_island_apply` 返回的 `modelSummary` 和 `planet_island_map` 里每栋自制楼的 `缩放 ×k 最终 W×D×H mm`，确认比例合适。

## 挡不挡路

锚点、模型池、微簇、替换里的模型按**整个占地**当实心的，人绕着走。别给模型带一大块底板或围墙，否则会把
门口和路堵住，质量检查报「人走不到」。（只有旧的 `placements` 摆放按积木件计算：贴地 4 mm 以下的板能走，
底部在 30 mm 以上的连廊、招牌能从下面过。）

## 导入、验收、原地更新、清理与复用

1. **先查地块**：用 `planet_island_map({ key })` 看清目标分区地块宽深和锚点空间。
2. **导入**：把模型写成本地文件（`.glb` 或积木 `.json`），调用 `planet_asset_import({ path, name })`（`path` 是绝对路径，可以有空格，不能有 `..`）。导入结果会返回 `asset.id`、`bounds`、静态几何 `warnings` 和验收提示。
3. **看四视图**：**导入后立刻调用 `planet_asset_view({ id })`**，宿主的无头浏览器会渲染正面（+Z）/ 侧面（+X）/ 俯视（+Y）/ 3/4 斜视四联图，并站在旁边放一个 36 mm 小人剪影与地面网格。直接目测门洞高度、层高比例、正面朝向、有无浮空零件或偏移原点。
4. **原地修正**：发现比例或造型有问题时，改本地文件后调用 `planet_asset_update({ id, path, name? })` **原地替换**——资产 ID 保持不变，时间戳自动刷新，所有已引用该 ID 的岛屿和草稿都会同步看到新版，不用反复导入新 ID 污染资产库。更新后再次 `planet_asset_view({ id })` 复查。
5. **清理废稿**：如果本会话导入了最终不用的试做模型，可用 `planet_asset_delete({ id })` 删掉（仅限当前会话导入、`ai !== false` 且未被任何岛屿/草稿/预设引用的模型）。
6. **写进蓝图**：确认无误后把 ID 写进 `plan.zones.*.pool`（支持 `{ model, weight, max }`）、`anchors[].model`、`vignettes[].parts[].model`、`replace.*` 或 `landmark`。

- **资产库是全星球共用的**：一个模型导入一次，任何岛的蓝图都能用。先 `planet_assets()` 看有没有现成的，
  别重复造。改名、换标签和原地更新后 ID 都不变，引用它的岛和预设都不受影响。
- `ai: false` 的模型是玩家留给自己的，写进草稿、原地更新和删除都会被拒绝。其他会话或玩家导入的模型不能用 `planet_asset_delete` 删除。
- **命名**：名字写清是什么、什么风格，例如「中世纪 石砌钟楼」「霓虹 小吃摊」。导入时名字最多 128 个字符，
  `planet_asset_rename` 改名时 1–60 个字符。
- **标签**：`planet_asset_tag({ id, tags })` 整个替换标签；最多 8 个，每个最多 20 个字符，自动去掉首尾空白和重复，
  区分大小写。建议固定用几类：风格（中世纪、霓虹）、用途（地标、住宅、灯、摊位、围栏）、位置（滨海、广场）。
  以后的 AI 靠它们在 `planet_assets` 里找模型。
- **跨岛复用**：同一套模型 + 配方存成预设（`planet_preset_save`），别的岛套用即可；分享给别的玩家用
  `planet_bundle_export`，内容相同的模型导入时复用同一个 ID。

## 自检清单

- [ ] 门至少 26 × 47.5 mm，楼层约 57.6 mm 一层，已在 `planet_asset_view` 里对照 36 mm 小人确认。
- [ ] 正面朝 +Z，底面在 y = 0，x/z 居中，导入返回的 `warnings` 为空（无悬空部件、无偏移）。
- [ ] 建筑窗户用 `mat: "window"`，点缀灯牌用小面积 `mat: "glow"`。
- [ ] 占地贴近 `planet_island_map` 报告的目标分区地块尺寸（避免缩放 < 0.55）。
- [ ] 三角形：重复用的 ≤ 6000，地标 ≤ 2 万，全岛 AI 模型加权合计 ≤ 12 万（原始 ≤ 18 万）。
- [ ] 没有大底板、围墙圈，不挡门口和路。
- [ ] 名字和标签写好，未使用的试做模型已用 `planet_asset_delete` 清理。

# 星球改岛指南（总览）

这份指南写给在 DSH 里用 `planet_*` 工具改岛的 AI。内容按插件代码写成，数字都是代码里的真实值。
用 `planet_guide()` 列出全部主题，用 `planet_guide({ topic: "growth" })` 这样读其中一篇。

## 星球是什么

- 一颗星球上漂着很多岛。**一座岛 = 一个项目**（工作区岛的 key 是 `ws:<workspaceId>`，目录岛是 `cwd:<路径>`，
  路径里的空格原样保留）。另有一只木筏（没有项目的对话）和空岛，它们不能改。
- **一个小人 = 一个对话**。对话越多，岛上的住宅越多；对话写得越多（模型的输出 token），岛的等级越高。
- 岛从「营地」长到「城市」共 6 级。等级只决定**解锁什么**，不改变岛的大小和地块切法：升级时已有的楼不挪位置。
- 岛的大小主要看住宅数（也就是对话数），项目文件多最多再加 8%。详见 `growth`。
- 每座岛的样子由**规则**决定：风格、预设、规划、成长方式，加上 AI 写的配方（蓝图）。摆在哪里全由规划器算，
  玩家和 AI 都只改规则，不手摆坐标（旧的 `placements` 坐标摆放仍能画，但已不推荐）。

## 你能改什么、不能改什么

能改（都先进草稿，玩家点「采用」才生效）：

| 能改的 | 怎么改 | 看哪篇 |
| --- | --- | --- |
| 房屋风格、地貌、地形、配色、主题装饰与解耦地面/路标/路灯/休闲风格 | 蓝图 `style`（含 `ground`、`roadMarkings`、`lampStyle`、`leisureStyle`）与 `terrain.zoneGround` | blueprint |
| 街道规划、主轴转角、密度、广场大小 | `plan.kind / turn / density / plaza` | blueprint、presets |
| 岛的轮廓（内置七种或自定义） | `plan.shape` | shape |
| 分区比例、模型池、层数、天际线、绿地 | `plan.zones / skyline / green`（v2） | blueprint、presets |
| 质检档位（普通 / 高密度都市） | `qualityProfile`（v2） | quality |
| 进阶：手写街区模板（含分层地面）、单地块控位、挖河架桥、自定义多边形 | `template`、`lots`、`terrain`、`extrude`（v2 进阶） | expert |
| 地标和语义位置上的模型 | `landmark`、`anchors`（v2） | blueprint |
| 每一级出现什么、多密、多高 | `stages`、各处的 `minLevel`、`growth` | growth、blueprint |
| 成组的小场景 | `vignettes`（v2） | blueprint |
| 用自制模型替换住宅、自带建筑、升级设施、专长建筑 | `replace`（v2） | models |
| 海岸样式 | `coast` | blueprint |
| 自制模型 | `planet_asset_import` 导入 → `planet_asset_view` 看四视图 → `planet_asset_update` 原地修 → 写进 pool / anchors / vignettes / replace | models |
| 玩家的预设和分享包 | `planet_preset_*`、`planet_bundle_*` | blueprint |

不能改：

- **等级**。等级来自对话写了多少，玩家也可以在「发展」里手动定级或调倍率；蓝图里没有等级字段，
  你没法让岛升级。你能做的是决定**每一级显示什么**（`stages`、`minLevel`、`growth`）。
- 对话数、住宅数、岛的大小滑杆、玩家的发展设置。
- 采用或丢弃草稿（只有玩家能点）。玩家或其他会话导入的模型、以及改模型的 `ai` 开关（玩家在模型库里操作；
  AI 只能用 `planet_asset_delete` 清理本会话自己导入且未被任何岛屿/草稿/预设引用的模型）。
- 玩家关掉了 `ai` 的模型：`planet_assets` 里 `ai: false` 的资产，写进草稿、原地更新或删除都会被拒绝。

## 推荐流程

1. `planet_guide()`：先读和这次改造有关的主题。第一次改岛至少读 `blueprint`、`presets`、`quality`。
2. `planet_islands()`：列出岛和目录。记下目标岛的 `key`、`level`、`size`、`style`，
   以及 `layout.floors`（数组长度就是住宅数）。目录里还有可用的 `styles / biomes / terrains / extras /
   coasts / plans`、每种风格的自带建筑 `fillers` 和休闲设施 `leisure`、每个蓝图旋钮的中文说明 `knobs`。
   目录是星球客户端上报的：玩家打开过一次星球，这里才是最新的。
3. `planet_island_get({ key })`：当前正式蓝图、版本号 `rev` 和最近 5 个版本。
4. `planet_draft_status({ key })`：这座岛有没有还没采用的草稿（每座岛同时只有一份）。有的话，在它上面接着改。
5. `planet_island_map({ key })`：文字地图——名义半径、每 30° 的海岸半径、广场、码头、道路、每栋楼的稳定地块键 `[lotKey]`、
   占位原因（`原因:lots指定 / 锚点:... / 模型池:... / 模板:...`）、占地和朝向、空地、各分区的真实地块尺寸范围（mm）、
   9 种语义锚点的位置、41×41 字符俯视图。**写配方和设计模型前先看它**，按目标分区的实际地块尺寸做模型，避免放进地块后被严重缩小。
6. `planet_island_view({ key })`：截图看现在的样子（默认开启 `showPeople: true`，在岛上渲染 36 mm 居民小人方便对照门洞与街道尺度；
   除 `angles` / `view: "street" | "closeup"` / `focus: { x, z }` / `night: true` 外，也支持传 `shots` 数组一次连拍 1–6 个自由 3D 机位，
   支持 `from`/`lookAt` 街道人眼镜头或 `target`/`yaw`/`pitch`/`dist` 环绕镜头，且每个镜头可单独设 `hour` 拍日夜对比）。
   模型看不了图或机器没有浏览器时返回文字地图。每个会话每分钟最多 15 次。
7. 设计：先定风格（含解耦 `ground`/`roadMarkings`/`lampStyle`/`leisureStyle` 与分区地面 `terrain.zoneGround`）和轮廓（`plan.shape`），
   再用 Planner 2.0 写配方（`plan.kind` + `plan.zones` + `anchors` + `replace.houses` 模型池/楼层映射 + `stages`）。
   如需手写街区模板（含分层地面）、挖河架桥或按地块键微调，请读进阶指南 `planet_guide({ topic: "expert" })`。
   用到自制模型时：造楼优先写**参数化建筑套件**（`kind: "building"`，见 `models`，改 `seed` 可一键产出整套住宅池并支持叠加自定义 `parts`），先 `planet_asset_import`，立刻用 `planet_asset_view({ id })` 检查带 36 mm 小人参照的四视图和几何提醒，
   不满意就用 `planet_asset_update` 原地改（保留原 ID），废稿可用 `planet_asset_delete` 清理。
8. **先试跑再保存**：大改前可用 `planet_island_apply({ key, blueprint, dryRun: true })` **零额度试跑**——不写入草稿、
   不消耗每分钟写入配额，直接返回两级质检（硬性 `errors` vs 软性 `warnings`）、`modelSummary` 与相对当前草稿/正式岛的
   **`mapDiff` 变更摘要**（新增/移除/移动/变更了哪些楼）。确认无硬性错误后，再去掉 `dryRun` 提交保存草稿（写明 `note`）。
9. 读返回结果：`warnings`、**`mapDiff`**（每一步到底动了哪些建筑）、`modelSummary`（自制模型的实际缩放倍数与最终毫米尺寸）
   和 **两级质量检查**（硬性 `errors` 阻塞通过，软性 `warnings` 只给建议不阻塞通过；高密度都市岛可设 `qualityProfile: "denseCity"`）。
   见 `quality`。
10. `planet_island_map({ key, draft: true })`、`planet_island_view({ key, draft: true })`：看草稿。
    两个工具都可以加 `level`（1–6）按那一级布局来看，例如 `planet_island_view({ key, draft: true, level: 1 })`、
    `level: 3`、`level: 6` 各看一次，再加 `view: "street"`（街道近景）和 `night: true`（夜景）确认细节；
    不写 `level` 就是岛现在的等级。
11. 修到质量检查通过，再告诉玩家：在星球上看草稿预览，满意就点「采用」。有问题时玩家也能采用
    （要再点一次确认），所以别把没修好的草稿说成好了。
12. 可选：`planet_preset_save` 存成玩家的预设，`planet_bundle_export` 导出分享包。

## 额度和限制

- 草稿写入和预设变更共用**每会话每分钟 30 次**：`planet_island_apply`（`dryRun: true` **不计额度**）、`planet_island_undo`、
  `planet_island_restore`、`planet_draft_place`、`planet_draft_remove`、`planet_preset_apply`、
  `planet_preset_save`、`planet_preset_delete`。大改建议先 `dryRun: true` 试跑再正式落盘。
- `planet_island_view` 每会话每分钟 15 次；`planet_asset_view` 每会话每分钟 12 次；`planet_island_map` 不限。
- v1 蓝图最多 8 KiB，v2 最多 256 KiB（UTF-8 JSON）。每座岛保留最近 50 个版本；草稿保留最近 200 步。
- 岛上所有 AI 模型实例加权合计上限 **12 万个三角形**（同款模型第 2 份起按 50% 计费，原始安全上限 18 万），超了从离岛心最远的开始不画（见 `models`）。

## 工具一览

| 工具 | 做什么 | 计额度 |
| --- | --- | --- |
| `planet_guide({ topic? })` | 本指南：不带参数列主题，带 `topic` 返回一篇 | 否 |
| `planet_islands()` | 岛和目录、旋钮说明 | 否 |
| `planet_island_get({ key })` | 正式蓝图、版本号、最近 5 个版本 | 否 |
| `planet_island_map({ key, draft?, level? })` | 文字地图（含稳定地块键、占位 `reason`、分区地块尺寸与模型缩放）；`level` 1–6 按那一级布局 | 否 |
| `planet_island_view({ key, draft?, level?, angles?, view?, focus?, night?, showPeople?, shots? })` | 岛屿截图（15 次/分钟）：默认带 36 mm 居民小人；支持 `overview`/`street`/`closeup`、`night` 或 `shots` 1–6 个自由 3D 机位 | 单独限额 |
| `planet_island_apply({ key, blueprint, note?, dryRun? })` | 存一步草稿（完整蓝图），返回两级质检、`mapDiff` 与模型缩放摘要；`dryRun: true` 零额度试跑不落盘 | 写入计（`dryRun` 否） |
| `planet_island_undo({ key })` | 把正式岛的上一版放进草稿 | 是 |
| `planet_island_restore({ key, rev })` | 把指定历史版放进草稿 | 是 |
| `planet_draft_status({ key })` | 草稿、步骤、最近的采用或丢弃结果、最近一次质量检查 | 否 |
| `planet_draft_place` / `planet_draft_remove` | 旧版坐标摆放的增删（不推荐） | 是 |
| `planet_assets()` | 资产库：ID、名称、标签、格式、尺寸、三角形数、`ai` | 否 |
| `planet_asset_import({ path, name })` | 导入本地 `.glb` 或积木 `.json`，返回 `bounds` 与静态几何 `warnings` | 否 |
| `planet_asset_view({ id })` | 渲染单个模型四视图（含 36 mm 小人参照，12 次/分钟） | 单独限额 |
| `planet_asset_update({ id, path, name? })` | 原地替换模型文件并保持原资产 ID 不变（自动刷新缓存） | 否 |
| `planet_asset_delete({ id })` | 删除本会话导入且未被任何岛屿/草稿/预设引用的模型 | 否 |
| `planet_asset_rename` / `planet_asset_tag` | 改名、换标签 | 否 |
| `planet_presets()` | 玩家保存的预设 | 否 |
| `planet_preset_save` / `planet_preset_apply` / `planet_preset_delete` | 存、套用（进草稿）、删预设 | 是 |
| `planet_bundle_export` / `planet_bundle_import` | 预设和模型的分享包 | 否 |

## 主题列表

| topic | 内容 |
| --- | --- |
| `index` | 本篇：星球是什么、能改什么、流程、工具 |
| `growth` | 成长算法：token → 点数 → 等级，对话 → 住宅，层数，岛的大小，每级解锁什么 |
| `blueprint` | 蓝图每个字段的类型、范围和作用；草稿、版本、预设、分享包 |
| `presets` | 内置预设怎么设计的：街区模板风格和规划器 2.0 风格各一个实例；好看的要点；常见错误 |
| `ground` | 地面的层级规则和可用的地面材质 |
| `quality` | 质量检查的每一项、阈值、怎么修 |
| `models` | 做模型：单位、小人比例、积木格式（含 `wedge`/`gable`/`arch`、`lines`、`door`）、24 色、12 万三角形预算 |
| `shape` | 岛的轮廓：内置七种和自定义格式 |
| `expert` | 进阶：手写街区模板 `template`（含分层地面 `surfaces`）、单地块 `lots`、挖河架桥 `terrain`、多边形 `extrude` |

## 几条最要紧的经验

- 中世纪、工业前哨、蒸汽工坊三种风格走**街区模板**（手工设计的街区，最好看）。蓝图里只要写了
  `plan.kind`、`plan.zones`、`anchors`、`landmark`、`fillers.only`、`placements`，或 `growth` 不是 `style`，
  这三种风格就改走规划器 2.0，模板就没了。见 `presets`。
- 先看地图再写配方；每步都读质量检查；最后用截图确认。
- 自制模型按小人的比例做（小人 36 模型毫米高），不要按真实米做，否则比人还小。见 `models`。

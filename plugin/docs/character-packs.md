# 自定义小人包与动作集

你可以为 DSH 星球添加自己的小人模型或动作集，无需修改插件代码。放进用户目录后，刷新星球页面即可在左下角 **「小人」** 菜单里一键切换。

## 放哪里

把自定义文件夹放到：

```text
~/.dsh/dsh-planet/packs/<id>/
```

- `<id>` 是包的唯一标识（建议用小写字母、数字和连字符，例如 `my-cat`）。
- 保留名字：`chibi`、`default`、`file` 不能用作 `<id>`。
- 如果用户目录里的 `<id>` 与内置包同名，会优先使用你的版本。

## 1. 自定义小人模型（`pack.json` + `model.glb`）

目录结构：

```text
~/.dsh/dsh-planet/packs/<id>/
├── pack.json       # 必填：包元数据与零件映射
├── model.glb       # 必填：按零件拆分的 glTF 二进制模型（贴图打包在内）
└── preview.png     # 可选：菜单与头像缩略图（建议 256×256）
```

### 坐标系与性能要求

- 骨架标准：`chibi-rig-1`。
- 单位：角色单位 `cu`（缩放为 1 时，1 `cu` = 0.001 星球单位，角色总高约 `46 cu`）。
- 朝向：`+Y` 向上，`+Z` 朝正前方（脸部朝向），`+X` 为角色左手边。
- 性能预算：单个角色所有零件合计建议 **≤ 8000 个三角形**。
- 镜像规则：`hand` 和 `leg` 只需做左侧一份，右侧由引擎自动镜像。

### 零件槽位（`parts`）

每个零件在 `model.glb` 中对应一个节点，其局部原点需预先对齐对应关节点：

| 槽位 | 挂接位置 | 局部原点 | 说明 |
| --- | --- | --- | --- |
| `torso` | 根（脚底）+ 髋高 | 髋关节点（站立离地 `LEG=12`） | 躯干、裙子、围裙等 |
| `head` | `torso` 脖子点（髋上 `NECK=14.2`） | 脖子 | 头部中心在原点上方约 `9.4` |
| `hair` | 跟随 `head` | 脖子 | 刘海、头顶、发饰等（随头转动） |
| `hairBack`（可选） | 跟随 `torso` | 脖子 | 长后发（随身体动，不随点头乱甩） |
| `eyes`（可选） | 跟随 `head` | 眼线（脖子上 `8`，前 `9.05`） | 眨眼时沿 Y 缩扁；省略则不眨眼 |
| `arm` | 肩（`±5.2`，髋上 `10.4`） | 肩 | 沿 `-Y` 垂下，标准长 `10` |
| `armUpper` / `armLower`（可选） | 肩 / 肘 | 肩 / 肘 | 弯肘时上下臂分段；不提供则均使用 `arm` |
| `hand` | 手部位置 | 手心 | 只需左侧一份，右侧自动镜像 |
| `leg` | 髋（`±3.3`） | 髋 | 沿 `-Y` 垂下，鞋底在 `y=-12`；右侧自动镜像 |
| `tail`（可选） | `torso` 髋点 | 髋 | 尾巴，走路与待机时会轻轻摆动 |

### `pack.json` 示例

```json
{
  "id": "my-character",
  "name": "我的小人",
  "kind": "parts",
  "rig": "chibi-rig-1",
  "model": "model.glb",
  "parts": {
    "torso": "torso",
    "head": "head",
    "hair": "hair",
    "hairBack": "hair_back",
    "eyes": "eyes",
    "arm": "arm",
    "armUpper": "arm_upper",
    "armLower": "arm_lower",
    "hand": "hand",
    "leg": "leg",
    "tail": "tail"
  },
  "dims": { "NECK": 14.2 },
  "seat": [[0, -3.2, 0], [9, -1.5, 0]],
  "bodyRadius": 9,
  "tint": null,
  "look": {
    "shading": "toon",
    "outline": { "color": "#15132A", "width": 0.45 },
    "shadow": "#9496CC"
  },
  "preview": "preview.png"
}
```

常用字段说明：
- `dims`：可选，用于微调骨架比例（如 `NECK`、`LEG`、`HEAD_TOP` 等）。
- `seat`：可选，坐下时的着地点（`torso` 坐标系），穿裙子时可指定裙摆着地点。
- `tint`：设 `null` 表示所有居民外观一致；也可传 `{ "parts": ["torso"], "palette": ["#f6a6b2", "#9ad0ec"] }` 让不同居民自动分配配色。
- `look.shading`：`"toon"`（两阶卡通明暗 + 描边）或 `"standard"`（平直着色）。
- 材质 `extras`（可选，在 Blender 导出 glb 时附加）：`toonShadow: "none"`（不分明暗，常用于脸部）或 `"#RRGGBB"`；`outline: "none"` 或 `"#RRGGBB"`。带 `KHR_materials_unlit` 的材质（如眼睛）不受光照也不描边。

## 2. 自定义动作集（`anims.json`）

动作集与模型解耦，任何使用 `chibi-rig-1` 骨架的模型都可以混搭任意动作集。在 `~/.dsh/dsh-planet/packs/<id>/anims.json` 中写入：

```json
{
  "id": "my-anims",
  "name": "自定义动作",
  "kind": "anims",
  "rig": "chibi-rig-1",
  "poses": {
    "cheer": {
      "loop": true,
      "duration": 0.9,
      "keys": [
        { "t": 0, "F": { "BOB": 0, "LX": 7, "LY": 22 } },
        { "t": 0.45, "F": { "BOB": 3 } }
      ]
    }
  }
}
```

未列出的姿势或关节字段会自动回退到内置「默认」动作集，关键帧之间平滑插值。可以参考插件目录 `packs/lively/anims.json` 与 `packs/maid/anims.json` 作为范例。

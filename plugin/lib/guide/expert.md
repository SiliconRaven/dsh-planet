# 进阶造岛指南（Expert Tier）

本篇面向需要精细控制城市骨架、一河两岸、单地块布局或自定义多边形体块的场景。常规改岛（解耦地面/路灯/路标、分区模型池、住宅模型池与按层映射、语义锚点、`dryRun` 与两级质检）已收录在 `blueprint` 和 `models` 里。

## 1. 数据驱动自定义街区模板（`blueprint.template`）

当你希望像内置中世纪/蒸汽预设一样精细排布「一河两岸」（例如外滩沿江历史建筑群 + 陆家嘴核心摩天楼群）并叠加多层地面材质时，直接写 `template`。只要 `template.skeleton.slots` 非空，岛会自动启用街区模板规划器：

```json
{
  "v": 2,
  "style": {
    "houseStyle": "cyberpunk",
    "biome": "city",
    "ground": "asphalt",
    "roadMarkings": "dashed",
    "lampStyle": "modern",
    "leisureStyle": "none"
  },
  "qualityProfile": "denseCity",
  "template": {
    "ground": "asphalt",
    "skeleton": {
      "plaza": { "x": 0.30, "z": 0.02, "r": 0.14 },
      "roads": [
        { "tier": "arterial", "w": 32, "pts": [[-0.86, 0.02], [0.86, 0.02]] },
        { "tier": "street",   "w": 24, "pts": [[-0.42, -0.76], [-0.42, 0.76]] }
      ],
      "canal": {
        "kind": "river",
        "w": 52,
        "pts": [[-0.04, -0.88], [0.05, 0], [-0.03, 0.88]],
        "bridges": [0.32, 0.68]
      },
      "surfaces": [
        { "kind": "rect",   "surface": "flagstone", "layer": 2, "x": -0.26, "z": 0, "w": 0.28, "d": 1.45, "yaw": 0 },
        { "kind": "circle", "surface": "cobble",    "layer": 3, "x": 0.30,  "z": 0.02, "r": 0.16 },
        { "kind": "poly",   "surface": "concrete",  "layer": 2, "pts": [[0.14,-0.55],[0.68,-0.55],[0.68,0.55],[0.14,0.55]] }
      ],
      "slots": [
        { "id": "bund_north", "zone": "waterfront", "x": -0.32, "z": -0.26, "w": 110, "d": 70, "yaw": 1.57, "template": "bund_row" },
        { "id": "ljz_core",   "zone": "core",       "x": 0.42,  "z": -0.24, "w": 120, "d": 120, "yaw": 0,   "template": "ljz_towers" }
      ]
    },
    "blocks": {
      "bund_row": {
        "ground": "flagstone",
        "items": [
          { "kind": "model", "model": "asset-bund-bank", "dx": 0, "dz": 0, "minLevel": 2 },
          { "kind": "home",  "dx": -34, "dz": 12 },
          { "kind": "tree",  "dx": 36,  "dz": 18 }
        ]
      },
      "ljz_towers": {
        "ground": "concrete",
        "items": [
          { "kind": "model", "model": "asset-spire", "dx": 0, "dz": 0, "minLevel": 4, "scale": 1.0 }
        ]
      }
    }
  }
}
```

关键约束：
- `skeleton` 坐标在归一化单位圆 `[-1, 1]`（按岛半径自动缩放）；`roads` ≤ 24 条；`slots` 1–64 个（`w`/`d` 支持归一化 `0.05..1` 或毫米 `20..600`，每个 `slot.template` 必须存在于 `blocks` 中）。
- `skeleton.surfaces`（≤ 32 块分层地面补丁）：支持 `rect`（需 `w, d`）、`circle`（需 `r`）、`poly`（需 `pts` ≥ 3 个顶点），`surface` 用标准地面材质名，`layer` 为 1–4 整数（数值大的覆盖小的）。
- `blocks` 1–32 个模板，每模板最多 32 个 `items`（`kind`: `home` / `model` / `tree` / `prop`，`minLevel` 1–6）。
- **块内偏移用毫米**：每个 `item` 的 `dx`/`dz`（或 `x`/`z`）单位都是**相对槽位中心的毫米（`[-500, 500]`）**，可以在同一个街区模板内精确排布多栋楼、住宅和行道树。
- **`model` 元素的 `w`/`d` 可省略**：省略时规划器直接使用模型自身真实尺寸（`1.0×` 比例），不会把行道树、长椅、报刊亭等小物件缩成 `0.46×`；只在需要主动限框时才传 `w`/`d`。
- **局部放置、不跨区挪动**：自定义街区模板元素只在所属街区局部微调；如果原地空间不足，规划器会**跳过该元素并在软性提醒（`warnings`）里写明槽位与原因**，不会把它跨区或跨河挪到岛另一侧。
- **地标优先占位与高楼间距规则**：自定义 `template` 里所有显式 `kind: "model"` 地标都会优先于溢出住宅落位，溢出兜底住宅不会抢占或挤缩显式模型槽位（若显式 `home` 槽位不足，规划器只在空余土地自动补齐住宅）；另外高楼过密（crowding）提醒只针对 `>= 120 mm` 的高楼，树、长椅、地铁口等矮小街景物件不会触发误报。

## 2. 按稳定地块键精确控位（`blueprint.lots`）

先用 `planet_island_map({ key, draft: true })` 读出每个地块的稳定键 `[lotKey]` 与当前占位 `reason`，再用 `lots` 精确干预（最多 64 个地块）：

```json
"lots": {
  "lot:core:0": {
    "model": "asset-main-tower",
    "mergeWith": ["lot:core:1"],
    "setback": 8,
    "gap": 4,
    "scale": 1.0,
    "yaw": 0,
    "minLevel": 3
  },
  "lot:commercial:2": {
    "model": "asset-corner-cafe",
    "setback": 6,
    "gap": 3
  }
}
```

- `mergeWith`（最多 4 个邻近地块键）：把相邻地块合并成一个大占地，适合放置大型地标或宽体综合楼。
- `setback`（0–40 mm）：向街内退线；`gap`（0–30 mm）：两侧缩进增加建筑呼吸间距；`scale`（0.3–2.0）、`yaw`（弧度）、`minLevel`（1–6）。

## 3. 岛内自定义路网、河流与桥梁（`blueprint.terrain`）

不写整套 `template` 时，也可以直接在 Planner 2.0 岛上叠加自定义道路、河流/运河和广场偏移：

```json
"terrain": {
  "roads": [
    { "tier": "main", "w": 30, "pts": [[-0.82, 0.08], [0.82, 0.08]] }
  ],
  "water": [
    { "kind": "river", "w": 46, "pts": [[-0.08, -0.88], [0.06, 0], [-0.05, 0.88]], "bridges": [0.34, 0.68] }
  ],
  "plaza": { "x": 0.26, "z": 0.0, "r": 0.13 },
  "zoneGround": { "core": "concrete", "waterfront": "flagstone", "green": "grass" }
}
```

- `roads` ≤ 16 条；`water` ≤ 8 条（每条 `bridges` ≤ 8 座，支持 `0–1` 沿线比例 `t` 或 `{ t, w, len, yaw }` 对象）。水域会自动避让建筑，桥梁保持小人可通行。

## 4. 自定义 2D 多边形拉伸体块（`extrude`）与 12 万三角形预算

在积木模型 JSON 中，除了基础体块与 `wedge` / `gable` / `arch`，还可用 `shape: "extrude"` 拉伸任意 2D 闭合多边形（3–24 个 `[x, z]` 顶点，单位 mm，高度传 `h` 或 `size[1]`，三角形数 = `4 × 顶点数`），非常适合 L 形建筑、折角裙房、八角亭或弧形切角摩天楼：

```json
{
  "lines": true,
  "parts": [
    {
      "shape": "extrude",
      "points": [[-28, -22], [28, -22], [28, 4], [4, 4], [4, 22], [-28, 22]],
      "h": 58,
      "pos": [0, 29, 0],
      "color": "#d9cfc1"
    },
    {
      "shape": "gable",
      "size": [58, 22, 28],
      "pos": [0, 69, -9],
      "color": "#a84432"
    }
  ]
}
```

- **12 万三角形预算与复用半价**：单岛所有 AI 模型加权上限为 **120,000** 三角形（原始安全硬上限 **180,000**）。相同 `modelId` 的第 1 份按 100% 计费、第 2 份起按 **50%** 计费，鼓励在住宅池、分区模型池与街区模板中复用精模。
- 每次迭代先用 `planet_island_apply({ key, blueprint, dryRun: true })` 零额度试跑，查看 `errors`、`warnings` 和 `mapDiff`，确认无硬伤后再落盘。

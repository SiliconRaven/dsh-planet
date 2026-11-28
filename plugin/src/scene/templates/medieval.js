/**
 * Pure data skeletons and block templates for the medieval (中世纪) style.
 * Uses only the full-scale medieval-kit.js models (matching 36 mm people and jettied houses).
 * Size-tiered skeletons:
 *   - small  (size <= 1.35): medieval-hamlet      (4 quadrant blocks around a cross road)
 *   - medium (1.35 - 1.95):  medieval-hill-castle (8 blocks + hilltop castle bailey)
 *   - large  (size > 1.95):  medieval-walled-town (12 blocks in a walled 3x3 city grid)
 * Block coordinates (size, x, z, path pts, w) are in model millimetres (+Z faces the street, yaw in degrees).
 * Skeleton coordinates (u, v, plaza.r) are normalized to the island radius (+v toward the dock).
 */

export const MEDIEVAL_PLANNED_MODELS = Object.freeze({
  "town-well": { w: 48, d: 48, h: 92, minLevel: 1, name: "广场井", color: 0xa29b8d },
  chapel: { w: 80, d: 120, h: 152, minLevel: 2, name: "小礼拜堂", color: 0xcdc4b4 },
  cathedral: { w: 216, d: 360, h: 552, minLevel: 5, name: "哥特大教堂", color: 0xd8d1c2 },
  "castle-tower": { w: 115, d: 115, h: 360, minLevel: 3, name: "城堡圆塔", color: 0x9b9488 },
  "castle-keep": { w: 182, d: 182, h: 390, minLevel: 4, name: "城堡主楼", color: 0xa7a093 },
  "castle-wall": { w: 216, d: 43, h: 180, minLevel: 3, name: "城墙直段", color: 0x948d81, templateOnly: true },
  "castle-gate": { w: 180, d: 108, h: 306, minLevel: 3, name: "城门楼", color: 0x8e8679, gate: true },
  guildhall: { w: 121, d: 88, h: 218, minLevel: 3, name: "行会厅", color: 0xcab89d },
});

export const MEDIEVAL_SKELETONS = [
  // ---- SMALL (size <= 1.35): 4 crisp quadrant blocks around a clean + road
  {
    id: "medieval-hamlet",
    look: "medieval",
    name: "中世纪小村",
    sizeTier: "small",
    minSize: 0.6,
    maxSize: 1.35,
    ground: "grass",
    innerGround: "dirt",
    plaza: { at: [0, 0], r: 0.22, surface: "flagstone" },
    roads: [
      { pts: [[0, 0.94], [0, 0], [0, -0.88]], tier: "arterial", surface: "cobble" },
      { pts: [[-0.88, 0], [0, 0], [0.88, 0]], tier: "street", surface: "cobble" },
    ],
    slots: [
      { at: [0.46, -0.46], yaw: 0, cell: [0.62, 0.62], accepts: ["compact-chapel"], minLevel: 1 },
      { at: [-0.46, -0.46], yaw: 0, cell: [0.62, 0.62], accepts: ["compact-guild"], minLevel: 1 },
      { at: [0.46, 0.46], yaw: -90, cell: [0.62, 0.62], accepts: ["compact-homes"], minLevel: 1 },
      { at: [-0.46, 0.46], yaw: 90, cell: [0.62, 0.62], accepts: ["compact-farm"], minLevel: 1 },
    ],
  },
  // ---- MEDIUM (1.35 < size <= 1.95): 8 blocks cleanly bounded by cross + upper/lower avenues
  {
    id: "medieval-hill-castle",
    look: "medieval",
    name: "山丘城堡与城下镇",
    sizeTier: "medium",
    minSize: 1.35,
    maxSize: 1.95,
    ground: "grass",
    innerGround: "dirt",
    innerPoly: [
      [-0.56, 0.80], [0.56, 0.80],
      [0.80, 0.44], [0.80, -0.44],
      [0.56, -0.80], [-0.56, -0.80],
      [-0.80, -0.44], [-0.80, 0.44],
    ],
    plaza: { at: [0, 0], r: 0.19, surface: "flagstone" },
    walls: {
      minLevel: 3,
      pts: [
        [-0.44, -0.50], [0.44, -0.50],
        [0.48, -0.82], [-0.48, -0.82],
      ],
      gates: [
        [0, -0.50],
      ],
    },
    roads: [
      { pts: [[0, 0.94], [0, 0], [0, -0.50], [0, -0.78]], tier: "arterial", surface: "cobble" },
      { pts: [[-0.88, 0], [0, 0], [0.88, 0]], tier: "street", surface: "cobble" },
      { pts: [[-0.78, 0.48], [0, 0.48], [0.78, 0.48]], tier: "alley", surface: "dirt" },
      { pts: [[-0.78, -0.48], [0, -0.48], [0.78, -0.48]], tier: "alley", surface: "dirt" },
    ],
    slots: [
      { at: [0.36, -0.25], yaw: 0, cell: [0.48, 0.34], accepts: ["cathedral-square"], minLevel: 1 },
      { at: [-0.36, -0.25], yaw: 0, cell: [0.48, 0.34], accepts: ["castle"], minLevel: 3 },
      { at: [0.36, 0.25], yaw: -90, cell: [0.48, 0.34], accepts: ["market-street"], minLevel: 1 },
      { at: [-0.36, 0.25], yaw: 90, cell: [0.48, 0.34], accepts: ["rowhouses", "homes"], minLevel: 1 },
      { at: [0.28, -0.68], yaw: 0, cell: [0.38, 0.28], accepts: ["craftsman-yard"], minLevel: 1 },
      { at: [-0.28, -0.68], yaw: 0, cell: [0.38, 0.28], accepts: ["compact-homes", "homes"], minLevel: 1 },
      { at: [0.28, 0.68], yaw: 180, cell: [0.38, 0.28], accepts: ["farmstead", "homes"], minLevel: 2 },
      { at: [-0.28, 0.68], yaw: 180, cell: [0.38, 0.28], accepts: ["rowhouses", "homes"], minLevel: 2 },
    ],
  },
  // ---- LARGE (size > 1.95): 12 blocks in a walled 3x3 city grid (4 inner + 8 outer)
  {
    id: "medieval-walled-town",
    look: "medieval",
    name: "围墙城门中世纪镇",
    sizeTier: "large",
    minSize: 1.95,
    maxSize: 3.5,
    ground: "grass",
    innerGround: "dirt",
    plaza: { at: [0, 0], r: 0.16, surface: "flagstone" },
    walls: {
      minLevel: 3,
      pts: [
        [-0.44, 0.90], [0.44, 0.90],
        [0.90, 0.44], [0.90, -0.44],
        [0.44, -0.90], [-0.44, -0.90],
        [-0.90, -0.44], [-0.90, 0.44],
      ],
      gates: [
        [0, 0.90],
        [0, -0.90],
        [0.90, 0],
        [-0.90, 0],
      ],
    },
    roads: [
      { pts: [[0, 0.96], [0, 0.90], [0, 0], [0, -0.90], [0, -0.94]], tier: "arterial", surface: "cobble" },
      { pts: [[-0.94, 0], [-0.90, 0], [0, 0], [0.90, 0], [0.94, 0]], tier: "street", surface: "cobble" },
      { pts: [[-0.78, 0.50], [0, 0.50], [0.78, 0.50]], tier: "alley", surface: "cobble" },
      { pts: [[-0.78, -0.50], [0, -0.50], [0.78, -0.50]], tier: "alley", surface: "cobble" },
      { pts: [[0.50, 0.78], [0.50, 0], [0.50, -0.78]], tier: "alley", surface: "dirt" },
      { pts: [[-0.50, 0.78], [-0.50, 0], [-0.50, -0.78]], tier: "alley", surface: "dirt" },
    ],
    slots: [
      // 4 inner blocks around central square
      { at: [0.26, -0.26], yaw: 0, cell: [0.38, 0.38], accepts: ["cathedral-square"], minLevel: 1 },
      { at: [-0.26, -0.26], yaw: 0, cell: [0.38, 0.38], accepts: ["castle"], minLevel: 3 },
      { at: [0.26, 0.26], yaw: -90, cell: [0.38, 0.38], accepts: ["market-street"], minLevel: 1 },
      { at: [-0.26, 0.26], yaw: 90, cell: [0.38, 0.38], accepts: ["rowhouses", "homes"], minLevel: 1 },
      // 4 North / South outer blocks
      { at: [0.26, -0.70], yaw: 0, cell: [0.36, 0.30], accepts: ["craftsman-yard"], minLevel: 1 },
      { at: [-0.26, -0.70], yaw: 0, cell: [0.36, 0.30], accepts: ["rowhouses", "homes"], minLevel: 1 },
      { at: [0.26, 0.70], yaw: 180, cell: [0.36, 0.30], accepts: ["farmstead", "homes"], minLevel: 2 },
      { at: [-0.26, 0.70], yaw: 180, cell: [0.36, 0.30], accepts: ["rowhouses", "homes"], minLevel: 2 },
      // 4 East / West outer blocks
      { at: [0.70, -0.26], yaw: -90, cell: [0.36, 0.30], accepts: ["guild-quarter"], minLevel: 2 },
      { at: [-0.70, -0.26], yaw: 90, cell: [0.36, 0.30], accepts: ["farmstead", "homes"], minLevel: 2 },
      { at: [0.70, 0.26], yaw: -90, cell: [0.36, 0.30], accepts: ["rowhouses", "homes"], minLevel: 2 },
      { at: [-0.70, 0.26], yaw: 90, cell: [0.36, 0.30], accepts: ["meadow-commons"], minLevel: 1 },
    ],
  },
];

export const MEDIEVAL_TEMPLATES = [
  // ---- Small-tier compact templates (cleanly fit size 1.0 quadrants)
  {
    id: "medieval-compact-chapel",
    look: "medieval",
    name: "礼拜堂小院",
    tags: ["compact-chapel", "civic"],
    size: [220, 200],
    ground: "flagstone",
    items: [
      { model: "chapel", x: -34, z: -20, yaw: 0, minLevel: 2 },
      { model: "town-well", x: 56, z: 36, yaw: 0, minLevel: 1 },
      { slot: "leisure", x: -48, z: 62, yaw: 0, minLevel: 1 },
      { slot: "infra:clockTower", x: 64, z: -48, yaw: 0, minLevel: 5 },
      { slot: "infra:lamp", x: 0, z: 82, yaw: 0, minLevel: 3 },
    ],
    paths: [
      { pts: [[0, 96], [0, 34]], w: 22, surface: "flagstone" },
    ],
  },
  {
    id: "medieval-compact-guild",
    look: "medieval",
    name: "行会工坊角",
    tags: ["compact-guild", "works"],
    size: [220, 200],
    ground: "cobble",
    items: [
      { model: "guildhall", x: -34, z: -26, yaw: 0, minLevel: 3 },
      { model: "castle-tower", x: 56, z: -32, yaw: 0, k: 0.72, minLevel: 3 },
      { slot: "works", x: -42, z: 54, yaw: 0, minLevel: 2 },
      { slot: "station", x: 52, z: 54, yaw: 0, minLevel: 1 },
      { slot: "infra:tallTower", x: 0, z: 66, yaw: 0, minLevel: 6 },
    ],
    paths: [
      { pts: [[0, 96], [0, 26]], w: 22, surface: "cobble" },
    ],
  },
  {
    id: "medieval-compact-homes",
    look: "medieval",
    name: "半木构民居组",
    tags: ["compact-homes", "homes"],
    size: [230, 200],
    ground: "cobble",
    items: [
      { home: true, houseKind: "gable", x: -56, z: 46, yaw: 0, minLevel: 1 },
      { home: true, houseKind: "merchant", x: 56, z: 46, yaw: 0, minLevel: 1 },
      { home: true, houseKind: "gable", x: -56, z: -46, yaw: 0, minLevel: 1 },
      { slot: "infra:well", x: 52, z: -44, yaw: 0, minLevel: 2 },
      { slot: "infra:stall", x: 0, z: 74, yaw: 0, minLevel: 4 },
      { tree: "round", x: 88, z: -72, minLevel: 1 },
    ],
    paths: [
      { pts: [[0, 96], [0, -10]], w: 20, surface: "cobble" },
    ],
  },
  {
    id: "medieval-compact-farm",
    look: "medieval",
    name: "农舍磨坊院",
    tags: ["compact-farm", "homes", "rural"],
    size: [230, 200],
    ground: "grass",
    items: [
      { home: true, houseKind: "thatch", x: -54, z: 44, yaw: 0, minLevel: 1 },
      { slot: "infra:pen", x: 54, z: -44, yaw: 0, minLevel: 2 },
      { slot: "infra:garden", x: -50, z: -46, yaw: 0, minLevel: 3 },
      { slot: "infra:windmill", x: 56, z: 44, yaw: 0, minLevel: 3 },
      { slot: "infra:campfire", x: 0, z: 12, yaw: 0, minLevel: 1 },
      { tree: "round", x: -92, z: -76, minLevel: 1 },
      { tree: "pine", x: 92, z: -76, minLevel: 1 },
    ],
    paths: [
      { pts: [[0, 96], [0, 0]], w: 18, surface: "dirt" },
    ],
  },
  // ---- Medium & Large templates
  {
    id: "medieval-cathedral-square",
    look: "medieval",
    name: "大教堂广场",
    tags: ["cathedral-square", "civic", "plaza"],
    size: [360, 400],
    ground: "flagstone",
    items: [
      { model: "town-well", x: -16, z: 146, yaw: 0, minLevel: 1 },
      { model: "chapel", x: -116, z: 36, yaw: 0, minLevel: 2 },
      { model: "cathedral", x: 34, z: -26, yaw: 0, k: 0.72, minLevel: 5 },
      { slot: "leisure", x: -116, z: 146, yaw: 0, minLevel: 1 },
      { slot: "infra:clockTower", x: 130, z: 136, yaw: 0, minLevel: 5 },
      { slot: "infra:lamp", x: -56, z: 178, yaw: 0, minLevel: 3 },
      { slot: "infra:lamp", x: 56, z: 178, yaw: 0, minLevel: 3 },
    ],
    paths: [
      { pts: [[0, 196], [0, 118], [-116, 118]], w: 26, surface: "flagstone" },
      { pts: [[0, 118], [34, 118]], w: 26, surface: "flagstone" },
    ],
  },
  {
    id: "medieval-castle",
    look: "medieval",
    name: "城堡要塞",
    tags: ["castle", "fortress", "landmark"],
    size: [380, 340],
    ground: "cobble",
    items: [
      { model: "castle-keep", x: 0, z: -56, yaw: 0, k: 0.86, minLevel: 4 },
      { model: "castle-tower", x: -124, z: -52, yaw: 0, k: 0.82, minLevel: 3 },
      { model: "castle-tower", x: 124, z: -52, yaw: 0, k: 0.82, minLevel: 3 },
      { model: "castle-gate", x: 0, z: 96, yaw: 0, k: 0.84, minLevel: 3 },
      { slot: "infra:tallTower", x: -122, z: 90, yaw: 0, minLevel: 6 },
      { slot: "infra:lamp", x: -60, z: 148, yaw: 0, minLevel: 3 },
      { slot: "infra:lamp", x: 60, z: 148, yaw: 0, minLevel: 3 },
    ],
    paths: [
      { pts: [[0, 166], [0, 28]], w: 28, surface: "cobble" },
    ],
  },
  {
    id: "medieval-market-street",
    look: "medieval",
    name: "行会集市商街",
    tags: ["market-street", "commercial"],
    size: [320, 240],
    ground: "cobble",
    items: [
      { model: "guildhall", x: -64, z: -48, yaw: 0, minLevel: 3 },
      { model: "town-well", x: 0, z: 46, yaw: 0, minLevel: 1 },
      { home: true, houseKind: "merchant", x: 82, z: -48, yaw: 0, minLevel: 1 },
      { slot: "infra:stall", x: -82, z: 58, yaw: 0, minLevel: 4 },
      { slot: "leisure", x: 88, z: 58, yaw: 0, minLevel: 1 },
      { slot: "infra:lamp", x: -132, z: 92, yaw: 0, minLevel: 3 },
      { slot: "infra:lamp", x: 132, z: 92, yaw: 0, minLevel: 3 },
    ],
    paths: [
      { pts: [[-148, 16], [148, 16]], w: 24, surface: "cobble" },
      { pts: [[0, 116], [0, 16]], w: 24, surface: "cobble" },
    ],
  },
  {
    id: "medieval-guild-quarter",
    look: "medieval",
    name: "行会商坊",
    tags: ["guild-quarter", "commercial"],
    size: [310, 240],
    ground: "cobble",
    items: [
      { model: "guildhall", x: -66, z: -46, yaw: 0, minLevel: 3 },
      { model: "chapel", x: 76, z: -38, yaw: 0, k: 0.85, minLevel: 2 },
      { home: true, houseKind: "merchant", x: -72, z: 56, yaw: 0, minLevel: 1 },
      { slot: "infra:stall", x: 66, z: 56, yaw: 0, minLevel: 4 },
      { tree: "round", x: 134, z: 88, minLevel: 1 },
    ],
    paths: [
      { pts: [[0, 116], [0, -10]], w: 22, surface: "cobble" },
    ],
  },
  {
    id: "medieval-craftsman-yard",
    look: "medieval",
    name: "工匠作坊院",
    tags: ["craftsman-yard", "works"],
    size: [300, 240],
    ground: "dirt",
    items: [
      { model: "guildhall", x: -72, z: -48, yaw: 0, minLevel: 3 },
      { slot: "works", x: 66, z: -42, yaw: 0, minLevel: 2 },
      { slot: "station", x: 64, z: 58, yaw: 0, minLevel: 1 },
      { slot: "infra:well", x: -14, z: 18, yaw: 0, minLevel: 2 },
      { slot: "infra:campfire", x: -78, z: 62, yaw: 0, minLevel: 1 },
    ],
    paths: [
      { pts: [[0, 116], [0, -16]], w: 22, surface: "dirt" },
      { pts: [[-102, 18], [102, 18]], w: 20, surface: "dirt" },
    ],
  },
  {
    id: "medieval-rowhouses",
    look: "medieval",
    name: "半木构联排街坊",
    tags: ["rowhouses", "homes"],
    size: [340, 260],
    ground: "cobble",
    items: [
      { home: true, houseKind: "gable", x: -88, z: 62, yaw: 0, minLevel: 1 },
      { home: true, houseKind: "merchant", x: 88, z: 62, yaw: 0, minLevel: 1 },
      { home: true, houseKind: "gable", x: -88, z: -62, yaw: 0, minLevel: 1 },
      { home: true, houseKind: "gable", x: 88, z: -62, yaw: 0, minLevel: 1 },
      { slot: "infra:well", x: 0, z: 4, yaw: 0, minLevel: 2 },
      { slot: "infra:lamp", x: 0, z: 108, yaw: 0, minLevel: 3 },
      { tree: "round", x: -148, z: -102, minLevel: 1 },
      { tree: "round", x: 148, z: -102, minLevel: 1 },
    ],
    paths: [
      { pts: [[-158, 0], [158, 0]], w: 22, surface: "cobble" },
      { pts: [[0, 126], [0, 0]], w: 22, surface: "cobble" },
    ],
  },
  {
    id: "medieval-farmstead",
    look: "medieval",
    name: "城外农舍草场",
    tags: ["farmstead", "homes", "rural"],
    size: [340, 250],
    ground: "grass",
    items: [
      { home: true, houseKind: "thatch", x: -84, z: 54, yaw: 0, minLevel: 1 },
      { home: true, houseKind: "thatch", x: 84, z: 54, yaw: 0, minLevel: 1 },
      { slot: "infra:pen", x: -104, z: -60, yaw: 0, minLevel: 2 },
      { slot: "infra:garden", x: 0, z: -60, yaw: 0, minLevel: 3 },
      { slot: "infra:windmill", x: 108, z: -58, yaw: 0, minLevel: 3 },
      { tree: "round", x: -148, z: 10, minLevel: 1 },
      { tree: "pine", x: 148, z: 12, minLevel: 1 },
      { tree: "round", x: -144, z: -96, minLevel: 1 },
    ],
    paths: [
      { pts: [[0, 120], [0, -10]], w: 20, surface: "dirt" },
      { pts: [[-98, -6], [104, -6]], w: 18, surface: "dirt" },
    ],
  },
  {
    id: "medieval-meadow-commons",
    look: "medieval",
    name: "林荫绿地广场",
    tags: ["meadow-commons", "park"],
    size: [300, 240],
    ground: "grass",
    items: [
      { model: "town-well", x: 0, z: 0, yaw: 0, minLevel: 1 },
      { slot: "leisure", x: -72, z: 48, yaw: 0, minLevel: 1 },
      { slot: "infra:garden", x: 74, z: 46, yaw: 0, minLevel: 3 },
      { tree: "round", x: -108, z: -64, minLevel: 1 },
      { tree: "round", x: 108, z: -64, minLevel: 1 },
      { tree: "pine", x: 0, z: -88, minLevel: 1 },
      { tree: "round", x: -116, z: 82, minLevel: 1 },
    ],
    paths: [
      { pts: [[0, 116], [0, -40]], w: 20, surface: "dirt" },
    ],
  },
];

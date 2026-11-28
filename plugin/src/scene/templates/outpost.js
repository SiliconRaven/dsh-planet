/**
 * Pure data skeletons and block templates for the industrial outpost (工业前哨) style.
 * Uses only the full-scale outpost-kit.js models (pipe-rack & chain-fence repeat at 120 mm).
 * Size-tiered skeletons:
 *   - small  (size <= 1.35): outpost-depot      (4 quadrant blocks around a cross road)
 *   - medium (1.35 - 1.95):  outpost-port-yard  (8 blocks + freight rail line)
 *   - large  (size > 1.95):  outpost-rail-plant (12 blocks in an orthogonal industrial grid + rail)
 * Block coordinates (size, x, z, path pts, w) are in model millimetres (+Z faces the street, yaw in degrees).
 * Skeleton coordinates (u, v, plaza.r) are normalized to the island radius (+v toward the dock).
 */

export const OUTPOST_PLANNED_MODELS = Object.freeze({
  "factory-hall": { w: 216, d: 144, h: 132, minLevel: 2, name: "锯齿顶厂房", color: 0x9aa3ac },
  smokestack: { w: 42, d: 42, h: 390, minLevel: 3, name: "工业烟囱", color: 0x737b84 },
  "pipe-rack": { w: 120, d: 28, h: 72, minLevel: 2, name: "管廊直段", color: 0x67727d, templateOnly: true },
  "silo-cluster": { w: 120, d: 96, h: 216, minLevel: 2, name: "筒仓群", color: 0xb4bac1 },
  "tank-farm": { w: 168, d: 144, h: 96, minLevel: 3, name: "储罐区", color: 0xa2aab2 },
  "chain-fence": { w: 120, d: 12, h: 46, minLevel: 1, name: "铁丝网围栏", color: 0x5d656e, templateOnly: true },
  "container-stack": { w: 225, d: 108, h: 140, minLevel: 1, name: "集装箱堆", color: 0xb86655 },
  "gantry-crane": { w: 240, d: 90, h: 210, minLevel: 4, name: "龙门吊", color: 0xd9a83b },
  "control-room": { w: 72, d: 48, h: 121, minLevel: 2, name: "控制室", color: 0xcfd5dc },
  "power-pylon": { w: 60, d: 60, h: 360, minLevel: 3, name: "高压电塔", color: 0x7c8691 },
  "cooling-tower": { w: 196, d: 196, h: 310, minLevel: 5, name: "冷却塔", color: 0xb8bec5 },
});

export const OUTPOST_SKELETONS = [
  // ---- SMALL (size <= 1.35): 4 quadrant industrial depot
  {
    id: "outpost-depot",
    look: "outpost",
    name: "小型工业补给站",
    sizeTier: "small",
    minSize: 0.6,
    maxSize: 1.35,
    ground: "gravel",
    plaza: { at: [0, 0], r: 0.20, surface: "concrete" },
    roads: [
      { pts: [[0, 0.94], [0, 0], [0, -0.88]], tier: "arterial", surface: "asphalt" },
      { pts: [[-0.88, 0], [0, 0], [0.88, 0]], tier: "street", surface: "asphalt" },
    ],
    slots: [
      { at: [0.46, -0.46], yaw: 0, cell: [0.62, 0.62], accepts: ["compact-plant"], minLevel: 1 },
      { at: [-0.46, -0.46], yaw: 0, cell: [0.62, 0.62], accepts: ["compact-yard"], minLevel: 1 },
      { at: [0.46, 0.46], yaw: -90, cell: [0.62, 0.62], accepts: ["compact-control"], minLevel: 1 },
      { at: [-0.46, 0.46], yaw: 90, cell: [0.62, 0.62], accepts: ["compact-dorm", "homes"], minLevel: 1 },
    ],
  },
  // ---- MEDIUM (1.35 < size <= 1.95): 8 blocks cleanly split by cross roads + freight rail
  {
    id: "outpost-port-yard",
    look: "outpost",
    name: "工业港口堆场",
    sizeTier: "medium",
    minSize: 1.35,
    maxSize: 1.95,
    ground: "gravel",
    plaza: { at: [0, 0], r: 0.18, surface: "concrete" },
    roads: [
      { pts: [[0, 0.94], [0, 0], [0, -0.88]], tier: "arterial", surface: "asphalt" },
      { pts: [[-0.88, 0], [0, 0], [0.88, 0]], tier: "street", surface: "asphalt" },
      { pts: [[-0.82, -0.48], [0.82, -0.48]], tier: "street", surface: "gravel", rail: "train" },
      { pts: [[-0.78, 0.48], [0, 0.48], [0.78, 0.48]], tier: "alley", surface: "concrete" },
    ],
    slots: [
      { at: [0.36, -0.25], yaw: 0, cell: [0.48, 0.34], accepts: ["factory"], minLevel: 1 },
      { at: [-0.36, -0.25], yaw: 0, cell: [0.48, 0.34], accepts: ["tank-farm"], minLevel: 1 },
      { at: [0.36, 0.25], yaw: -90, cell: [0.48, 0.34], accepts: ["container-yard"], minLevel: 1 },
      { at: [-0.36, 0.25], yaw: 90, cell: [0.48, 0.34], accepts: ["dormitory", "homes"], minLevel: 1 },
      { at: [0.28, -0.68], yaw: 0, cell: [0.38, 0.28], accepts: ["power-station"], minLevel: 2 },
      { at: [-0.28, -0.68], yaw: 0, cell: [0.38, 0.28], accepts: ["control-center"], minLevel: 1 },
      { at: [0.28, 0.68], yaw: 180, cell: [0.38, 0.28], accepts: ["dormitory", "homes"], minLevel: 2 },
      { at: [-0.28, 0.68], yaw: 180, cell: [0.38, 0.28], accepts: ["compact-dorm", "homes"], minLevel: 2 },
    ],
  },
  // ---- LARGE (size > 1.95): 12 blocks in a crisp industrial grid + freight rail line
  {
    id: "outpost-rail-plant",
    look: "outpost",
    name: "铁路贯穿工业厂区",
    sizeTier: "large",
    minSize: 1.95,
    maxSize: 3.5,
    ground: "gravel",
    plaza: { at: [0, 0], r: 0.16, surface: "concrete" },
    roads: [
      { pts: [[0, 0.96], [0, 0], [0, -0.92]], tier: "arterial", surface: "asphalt" },
      { pts: [[-0.92, 0], [0, 0], [0.92, 0]], tier: "arterial", surface: "asphalt" },
      { pts: [[-0.82, -0.50], [0.82, -0.50]], tier: "street", surface: "gravel", rail: "train" },
      { pts: [[-0.80, 0.50], [0, 0.50], [0.80, 0.50]], tier: "alley", surface: "concrete" },
      { pts: [[0.50, 0.78], [0.50, 0], [0.50, -0.78]], tier: "alley", surface: "asphalt" },
      { pts: [[-0.50, 0.78], [-0.50, 0], [-0.50, -0.78]], tier: "alley", surface: "asphalt" },
    ],
    slots: [
      // 4 inner blocks
      { at: [0.26, -0.26], yaw: 0, cell: [0.38, 0.38], accepts: ["factory"], minLevel: 1 },
      { at: [-0.26, -0.26], yaw: 0, cell: [0.38, 0.38], accepts: ["tank-farm"], minLevel: 1 },
      { at: [0.26, 0.26], yaw: -90, cell: [0.38, 0.38], accepts: ["container-yard"], minLevel: 1 },
      { at: [-0.26, 0.26], yaw: 90, cell: [0.38, 0.38], accepts: ["dormitory", "homes"], minLevel: 1 },
      // 4 North / South outer blocks
      { at: [0.26, -0.70], yaw: 0, cell: [0.36, 0.30], accepts: ["power-station"], minLevel: 2 },
      { at: [-0.26, -0.70], yaw: 0, cell: [0.36, 0.30], accepts: ["silo-depot"], minLevel: 1 },
      { at: [0.26, 0.70], yaw: 180, cell: [0.36, 0.30], accepts: ["control-center"], minLevel: 1 },
      { at: [-0.26, 0.70], yaw: 180, cell: [0.36, 0.30], accepts: ["dormitory", "homes"], minLevel: 2 },
      // 4 East / West outer blocks
      { at: [0.70, -0.26], yaw: -90, cell: [0.36, 0.30], accepts: ["staging-yard"], minLevel: 1 },
      { at: [-0.70, -0.26], yaw: 90, cell: [0.36, 0.30], accepts: ["factory"], minLevel: 2 },
      { at: [0.70, 0.26], yaw: -90, cell: [0.36, 0.30], accepts: ["dormitory", "homes"], minLevel: 2 },
      { at: [-0.70, 0.26], yaw: 90, cell: [0.36, 0.30], accepts: ["silo-depot"], minLevel: 2 },
    ],
  },
];

export const OUTPOST_TEMPLATES = [
  // ---- Small-tier compact templates
  {
    id: "outpost-compact-plant",
    look: "outpost",
    name: "紧凑厂房单元",
    tags: ["compact-plant", "works"],
    size: [240, 210],
    ground: "concrete",
    items: [
      { model: "factory-hall", x: -24, z: -32, yaw: 0, k: 0.76, minLevel: 2 },
      { model: "smokestack", x: 76, z: -42, yaw: 0, minLevel: 3 },
      { slot: "works", x: -46, z: 54, yaw: 0, minLevel: 2 },
      { slot: "station", x: 54, z: 54, yaw: 0, minLevel: 1 },
    ],
    paths: [
      { pts: [[0, 102], [0, 24]], w: 22, surface: "concrete" },
    ],
  },
  {
    id: "outpost-compact-yard",
    look: "outpost",
    name: "紧凑堆场筒仓",
    tags: ["compact-yard", "logistics"],
    size: [240, 210],
    ground: "gravel",
    items: [
      { model: "container-stack", x: -12, z: -42, yaw: 0, k: 0.72, minLevel: 1 },
      { model: "silo-cluster", x: -46, z: 42, yaw: 0, k: 0.74, minLevel: 2 },
      { model: "power-pylon", x: 64, z: 42, yaw: 0, minLevel: 3 },
      { slot: "infra:tallTower", x: 68, z: -42, yaw: 0, minLevel: 6 },
    ],
    paths: [
      { pts: [[0, 102], [0, 16]], w: 20, surface: "concrete" },
    ],
  },
  {
    id: "outpost-compact-control",
    look: "outpost",
    name: "紧凑控制站",
    tags: ["compact-control", "civic"],
    size: [220, 200],
    ground: "concrete",
    items: [
      { model: "control-room", x: -46, z: -34, yaw: 0, minLevel: 2 },
      { slot: "infra:clockTower", x: 46, z: -34, yaw: 0, minLevel: 5 },
      { slot: "infra:well", x: -48, z: 42, yaw: 0, minLevel: 2 },
      { slot: "infra:stall", x: 48, z: 42, yaw: 0, minLevel: 4 },
      { slot: "infra:windmill", x: 0, z: 72, yaw: 0, minLevel: 3 },
    ],
    paths: [
      { pts: [[0, 96], [0, 0]], w: 22, surface: "concrete" },
    ],
  },
  {
    id: "outpost-compact-dorm",
    look: "outpost",
    name: "紧凑宿舍区",
    tags: ["compact-dorm", "homes"],
    size: [230, 200],
    ground: "concrete",
    items: [
      { home: true, x: -56, z: 46, yaw: 0, minLevel: 1 },
      { home: true, x: 56, z: 46, yaw: 0, minLevel: 1 },
      { home: true, x: -56, z: -46, yaw: 0, minLevel: 1 },
      { slot: "leisure", x: 52, z: -44, yaw: 0, minLevel: 1 },
      { slot: "infra:campfire", x: 0, z: 12, yaw: 0, minLevel: 1 },
      { slot: "infra:pen", x: 0, z: -70, yaw: 0, minLevel: 2 },
      { slot: "infra:garden", x: 0, z: 76, yaw: 0, minLevel: 3 },
    ],
    paths: [
      { pts: [[0, 96], [0, -10]], w: 20, surface: "concrete" },
    ],
  },
  // ---- Medium & Large templates
  {
    id: "outpost-factory",
    look: "outpost",
    name: "锯齿厂房区",
    tags: ["factory", "works"],
    size: [340, 280],
    ground: "concrete",
    items: [
      { model: "factory-hall", x: -46, z: -52, yaw: 0, minLevel: 2 },
      { model: "smokestack", x: 108, z: -58, yaw: 0, minLevel: 3 },
      { model: "pipe-rack", x: -60, z: 34, yaw: 0, minLevel: 2 },
      { model: "pipe-rack", x: 60, z: 34, yaw: 0, minLevel: 2 },
      { slot: "works", x: -78, z: 90, yaw: 0, minLevel: 2 },
      { slot: "station", x: 78, z: 90, yaw: 0, minLevel: 1 },
    ],
    paths: [
      { pts: [[0, 136], [0, 14]], w: 26, surface: "concrete" },
      { pts: [[-148, 58], [148, 58]], w: 20, surface: "concrete" },
    ],
  },
  {
    id: "outpost-tank-farm",
    look: "outpost",
    name: "储罐与筒仓区",
    tags: ["tank-farm", "storage"],
    size: [360, 280],
    ground: "gravel",
    items: [
      { model: "tank-farm", x: -76, z: -34, yaw: 0, minLevel: 3 },
      { model: "silo-cluster", x: 90, z: -42, yaw: 0, minLevel: 2 },
      { model: "pipe-rack", x: -60, z: 54, yaw: 0, minLevel: 2 },
      { model: "pipe-rack", x: 60, z: 54, yaw: 0, minLevel: 2 },
      { model: "chain-fence", x: -116, z: -124, yaw: 0, minLevel: 1 },
      { model: "chain-fence", x: 0, z: -124, yaw: 0, minLevel: 1 },
      { model: "chain-fence", x: 116, z: -124, yaw: 0, minLevel: 1 },
    ],
    paths: [
      { pts: [[0, 136], [0, 26]], w: 22, surface: "concrete" },
    ],
  },
  {
    id: "outpost-container-yard",
    look: "outpost",
    name: "龙门吊集装箱堆场",
    tags: ["container-yard", "logistics"],
    size: [360, 320],
    ground: "gravel",
    items: [
      { model: "container-stack", x: -28, z: -70, yaw: 0, minLevel: 1 },
      { model: "gantry-crane", x: -28, z: 32, yaw: 0, minLevel: 4 },
      { model: "chain-fence", x: -116, z: -144, yaw: 0, minLevel: 1 },
      { model: "chain-fence", x: 0, z: -144, yaw: 0, minLevel: 1 },
      { model: "chain-fence", x: 116, z: -144, yaw: 0, minLevel: 1 },
      { slot: "station", x: 120, z: 82, yaw: 0, minLevel: 1 },
      { slot: "infra:pen", x: 120, z: -50, yaw: 0, minLevel: 2 },
    ],
    paths: [
      { pts: [[-162, 118], [162, 118]], w: 24, surface: "concrete" },
      { pts: [[0, 156], [0, 118]], w: 24, surface: "concrete" },
    ],
  },
  {
    id: "outpost-dormitory",
    look: "outpost",
    name: "集装箱宿舍区",
    tags: ["dormitory", "homes"],
    size: [340, 260],
    ground: "concrete",
    items: [
      { home: true, x: -88, z: 62, yaw: 0, minLevel: 1 },
      { home: true, x: 88, z: 62, yaw: 0, minLevel: 1 },
      { home: true, x: -88, z: -62, yaw: 0, minLevel: 1 },
      { home: true, x: 88, z: -62, yaw: 0, minLevel: 1 },
      { slot: "leisure", x: 0, z: -12, yaw: 0, minLevel: 1 },
      { slot: "infra:campfire", x: 0, z: 72, yaw: 0, minLevel: 1 },
      { slot: "infra:garden", x: -138, z: -4, yaw: 90, minLevel: 3 },
      { slot: "infra:lamp", x: 140, z: 78, yaw: 0, minLevel: 3 },
    ],
    paths: [
      { pts: [[-158, 2], [158, 2]], w: 22, surface: "concrete" },
      { pts: [[0, 126], [0, 2]], w: 24, surface: "concrete" },
    ],
  },
  {
    id: "outpost-control-center",
    look: "outpost",
    name: "前哨控制中心",
    tags: ["control-center", "civic"],
    size: [280, 220],
    ground: "concrete",
    items: [
      { model: "control-room", x: -64, z: -40, yaw: 0, minLevel: 2 },
      { slot: "station", x: 64, z: -38, yaw: 0, minLevel: 1 },
      { slot: "infra:clockTower", x: 0, z: -68, yaw: 0, minLevel: 5 },
      { slot: "infra:well", x: -64, z: 52, yaw: 0, minLevel: 2 },
      { slot: "infra:stall", x: 64, z: 52, yaw: 0, minLevel: 4 },
      { slot: "infra:lamp", x: 0, z: 92, yaw: 0, minLevel: 3 },
    ],
    paths: [
      { pts: [[0, 108], [0, -12]], w: 24, surface: "concrete" },
      { pts: [[-102, 12], [102, 12]], w: 20, surface: "concrete" },
    ],
  },
  {
    id: "outpost-power-station",
    look: "outpost",
    name: "工业电力与冷却站",
    tags: ["power-station", "landmark"],
    size: [360, 280],
    ground: "gravel",
    items: [
      { model: "cooling-tower", x: -64, z: -20, yaw: 0, minLevel: 5 },
      { model: "power-pylon", x: 96, z: -60, yaw: 0, minLevel: 3 },
      { model: "chain-fence", x: -116, z: -124, yaw: 0, minLevel: 1 },
      { model: "chain-fence", x: 0, z: -124, yaw: 0, minLevel: 1 },
      { model: "chain-fence", x: 116, z: -124, yaw: 0, minLevel: 1 },
      { slot: "infra:tallTower", x: 94, z: 62, yaw: 0, minLevel: 6 },
      { slot: "infra:windmill", x: -62, z: 96, yaw: 0, minLevel: 3 },
    ],
    paths: [
      { pts: [[0, 136], [0, 26]], w: 22, surface: "concrete" },
    ],
  },
  {
    id: "outpost-silo-depot",
    look: "outpost",
    name: "筒仓与货栈区",
    tags: ["silo-depot", "storage"],
    size: [320, 250],
    ground: "gravel",
    items: [
      { model: "silo-cluster", x: -72, z: -38, yaw: 0, minLevel: 2 },
      { model: "control-room", x: 74, z: -42, yaw: 0, minLevel: 2 },
      { model: "pipe-rack", x: 0, z: 48, yaw: 0, minLevel: 2 },
      { slot: "infra:lamp", x: -118, z: 84, yaw: 0, minLevel: 3 },
      { tree: "shrub", x: 122, z: 84, minLevel: 1 },
    ],
    paths: [
      { pts: [[0, 120], [0, 18]], w: 22, surface: "concrete" },
    ],
  },
  {
    id: "outpost-staging-yard",
    look: "outpost",
    name: "装卸集结场",
    tags: ["staging-yard", "logistics"],
    size: [320, 250],
    ground: "concrete",
    items: [
      { model: "container-stack", x: -24, z: -44, yaw: 0, k: 0.85, minLevel: 1 },
      { model: "power-pylon", x: 96, z: 46, yaw: 0, minLevel: 3 },
      { slot: "leisure", x: -72, z: 56, yaw: 0, minLevel: 1 },
      { tree: "shrub", x: -124, z: -86, minLevel: 1 },
      { tree: "shrub", x: 124, z: -86, minLevel: 1 },
    ],
    paths: [
      { pts: [[0, 120], [0, 20]], w: 24, surface: "concrete" },
    ],
  },
];

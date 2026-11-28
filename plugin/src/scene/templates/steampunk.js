/**
 * Pure data skeletons and block templates for the steampunk (蒸汽工坊) style.
 * Uses only the full-scale steam-kit.js models (brick-factory, gasometer, foundry, brick-warehouse,
 * tram-stop, airship-mast, canal-bridge) and Victorian brick terraces.
 * Size-tiered skeletons:
 *   - small  (size <= 1.35): steampunk-station      (4 quadrant blocks around tram cross)
 *   - medium (1.35 - 1.95):  steampunk-clock-radial (8 blocks around tram avenues)
 *   - large  (size > 1.95):  steampunk-canal-town   (12 blocks + northern canal with 3 iron bridges)
 * Block coordinates (size, x, z, path pts, w) are in model millimetres (+Z faces the street, yaw in degrees).
 * Skeleton coordinates (u, v, plaza.r) are normalized to the island radius (+v toward the dock).
 */

export const STEAMPUNK_PLANNED_MODELS = Object.freeze({
  "brick-factory": { w: 160, d: 100, h: 300, minLevel: 2, name: "红砖蒸汽工厂", color: 0x9f5a46 },
  gasometer: { w: 140, d: 140, h: 144, minLevel: 3, name: "铁架储气罐", color: 0x5c686e },
  foundry: { w: 160, d: 120, h: 300, minLevel: 4, name: "蒸汽铸造厂", color: 0x7c4a3a },
  "tram-stop": { w: 120, d: 48, h: 68, minLevel: 2, name: "有轨电车站亭", color: 0x7b5c43 },
  "brick-warehouse": { w: 110, d: 70, h: 140, minLevel: 1, name: "红砖货栈", color: 0x8e5240 },
  "airship-mast": { w: 80, d: 80, h: 320, minLevel: 5, name: "飞艇系泊塔", color: 0xb68a48 },
  "canal-bridge": { w: 140, d: 40, h: 84, minLevel: 3, name: "铁桁运河桥", color: 0x4f5a60, bridge: true },
});

export const STEAMPUNK_SKELETONS = [
  // ---- SMALL (size <= 1.35): 4 quadrant blocks around clean tram cross
  {
    id: "steampunk-station",
    look: "steampunk",
    name: "蒸汽驿站小坊",
    sizeTier: "small",
    minSize: 0.6,
    maxSize: 1.35,
    ground: "cinder",
    plaza: { at: [0, 0], r: 0.20, surface: "flagstone" },
    roads: [
      { pts: [[0, 0.94], [0, 0], [0, -0.88]], tier: "arterial", surface: "brick", rail: "tram" },
      { pts: [[-0.88, 0], [0, 0], [0.88, 0]], tier: "street", surface: "brick" },
    ],
    slots: [
      { at: [0.46, -0.46], yaw: 0, cell: [0.62, 0.62], accepts: ["compact-works"], minLevel: 1 },
      { at: [-0.46, -0.46], yaw: 0, cell: [0.62, 0.62], accepts: ["compact-gas"], minLevel: 1 },
      { at: [0.46, 0.46], yaw: -90, cell: [0.62, 0.62], accepts: ["compact-tram"], minLevel: 1 },
      { at: [-0.46, 0.46], yaw: 90, cell: [0.62, 0.62], accepts: ["compact-terrace", "homes"], minLevel: 1 },
    ],
  },
  // ---- MEDIUM (1.35 < size <= 1.95): 8 blocks around tram cross + upper/lower avenues
  {
    id: "steampunk-clock-radial",
    look: "steampunk",
    name: "钟楼电车砖街镇",
    sizeTier: "medium",
    minSize: 1.35,
    maxSize: 1.95,
    ground: "cinder",
    plaza: { at: [0, 0], r: 0.18, surface: "flagstone" },
    roads: [
      { pts: [[0, 0.94], [0, 0], [0, -0.88]], tier: "arterial", surface: "brick", rail: "tram" },
      { pts: [[-0.88, 0], [0, 0], [0.88, 0]], tier: "street", surface: "brick", rail: "tram" },
      { pts: [[-0.78, 0.48], [0, 0.48], [0.78, 0.48]], tier: "alley", surface: "brick" },
      { pts: [[-0.78, -0.48], [0, -0.48], [0.78, -0.48]], tier: "alley", surface: "brick" },
    ],
    slots: [
      { at: [0.36, -0.25], yaw: 0, cell: [0.48, 0.34], accepts: ["factory"], minLevel: 1 },
      { at: [-0.36, -0.25], yaw: 0, cell: [0.48, 0.34], accepts: ["foundry"], minLevel: 1 },
      { at: [0.36, 0.25], yaw: -90, cell: [0.48, 0.34], accepts: ["tram-plaza"], minLevel: 1 },
      { at: [-0.36, 0.25], yaw: 90, cell: [0.48, 0.34], accepts: ["brick-rowhouses", "homes"], minLevel: 1 },
      { at: [0.28, -0.68], yaw: 0, cell: [0.38, 0.28], accepts: ["gasometer-yard"], minLevel: 2 },
      { at: [-0.28, -0.68], yaw: 0, cell: [0.38, 0.28], accepts: ["airship-yard"], minLevel: 2 },
      { at: [0.28, 0.68], yaw: 180, cell: [0.38, 0.28], accepts: ["brick-rowhouses", "homes"], minLevel: 2 },
      { at: [-0.28, 0.68], yaw: 180, cell: [0.38, 0.28], accepts: ["victorian-park"], minLevel: 1 },
    ],
  },
  // ---- LARGE (size > 1.95): 12 blocks in a full Victorian industrial grid + northern canal with 3 iron bridges
  {
    id: "steampunk-canal-town",
    look: "steampunk",
    name: "运河电车蒸汽镇",
    sizeTier: "large",
    minSize: 1.95,
    maxSize: 3.5,
    ground: "cinder",
    plaza: { at: [0, 0], r: 0.16, surface: "flagstone" },
    canal: {
      pts: [[-0.86, -0.50], [0.86, -0.50]],
      w: 0.044,
      bridges: [
        { at: [0, -0.50], yaw: 90, w: 0.040, model: "canal-bridge" },
        { at: [-0.50, -0.50], yaw: 90, w: 0.036, model: "canal-bridge" },
        { at: [0.50, -0.50], yaw: 90, w: 0.036, model: "canal-bridge" },
      ],
    },
    roads: [
      { pts: [[0, 0.96], [0, 0], [0, -0.50], [0, -0.92]], tier: "arterial", surface: "brick", rail: "tram" },
      { pts: [[-0.92, 0], [0, 0], [0.92, 0]], tier: "arterial", surface: "brick", rail: "tram" },
      { pts: [[-0.80, 0.50], [0, 0.50], [0.80, 0.50]], tier: "street", surface: "brick" },
      { pts: [[0.50, 0.78], [0.50, 0], [0.50, -0.50], [0.50, -0.78]], tier: "alley", surface: "brick" },
      { pts: [[-0.50, 0.78], [-0.50, 0], [-0.50, -0.50], [-0.50, -0.78]], tier: "alley", surface: "brick" },
    ],
    slots: [
      // 4 inner blocks around central square
      { at: [0.26, -0.26], yaw: 0, cell: [0.38, 0.36], accepts: ["factory"], minLevel: 1 },
      { at: [-0.26, -0.26], yaw: 0, cell: [0.38, 0.36], accepts: ["foundry"], minLevel: 1 },
      { at: [0.26, 0.26], yaw: -90, cell: [0.38, 0.38], accepts: ["tram-plaza"], minLevel: 1 },
      { at: [-0.26, 0.26], yaw: 90, cell: [0.38, 0.38], accepts: ["brick-rowhouses", "homes"], minLevel: 1 },
      // 4 North (across canal) / South outer blocks
      { at: [0.26, -0.72], yaw: 0, cell: [0.36, 0.28], accepts: ["gasometer-yard"], minLevel: 2 },
      { at: [-0.26, -0.72], yaw: 0, cell: [0.36, 0.28], accepts: ["airship-yard"], minLevel: 2 },
      { at: [0.26, 0.70], yaw: 180, cell: [0.36, 0.30], accepts: ["brick-rowhouses", "homes"], minLevel: 1 },
      { at: [-0.26, 0.70], yaw: 180, cell: [0.36, 0.30], accepts: ["victorian-park"], minLevel: 1 },
      // 4 East / West outer blocks
      { at: [0.70, -0.26], yaw: -90, cell: [0.36, 0.30], accepts: ["warehouse-row"], minLevel: 1 },
      { at: [-0.70, -0.26], yaw: 90, cell: [0.36, 0.30], accepts: ["factory"], minLevel: 2 },
      { at: [0.70, 0.26], yaw: -90, cell: [0.36, 0.30], accepts: ["brick-rowhouses", "homes"], minLevel: 2 },
      { at: [-0.70, 0.26], yaw: 90, cell: [0.36, 0.30], accepts: ["warehouse-row"], minLevel: 2 },
    ],
  },
];

export const STEAMPUNK_TEMPLATES = [
  // ---- Small-tier compact templates
  {
    id: "steampunk-compact-works",
    look: "steampunk",
    name: "紧凑红砖工坊",
    tags: ["compact-works", "works"],
    size: [230, 200],
    ground: "cinder",
    items: [
      { model: "brick-factory", x: -20, z: -32, yaw: 0, k: 0.78, minLevel: 2 },
      { slot: "works", x: -48, z: 54, yaw: 0, minLevel: 2 },
      { slot: "station", x: 52, z: 54, yaw: 0, minLevel: 1 },
    ],
    paths: [
      { pts: [[0, 96], [0, 18]], w: 22, surface: "brick" },
    ],
  },
  {
    id: "steampunk-compact-gas",
    look: "steampunk",
    name: "紧凑储气飞艇场",
    tags: ["compact-gas", "storage"],
    size: [230, 200],
    ground: "cinder",
    items: [
      { model: "gasometer", x: -42, z: -26, yaw: 0, k: 0.72, minLevel: 3 },
      { model: "airship-mast", x: 56, z: -34, yaw: 0, k: 0.80, minLevel: 5 },
      { slot: "infra:tallTower", x: 58, z: 50, yaw: 0, minLevel: 6 },
      { slot: "infra:windmill", x: -48, z: 54, yaw: 0, minLevel: 3 },
    ],
    paths: [
      { pts: [[0, 96], [0, 20]], w: 20, surface: "brick" },
    ],
  },
  {
    id: "steampunk-compact-tram",
    look: "steampunk",
    name: "紧凑电车货栈",
    tags: ["compact-tram", "civic"],
    size: [230, 200],
    ground: "flagstone",
    items: [
      { model: "tram-stop", x: -24, z: 56, yaw: 0, k: 0.80, minLevel: 2 },
      { model: "brick-warehouse", x: -44, z: -38, yaw: 0, k: 0.80, minLevel: 1 },
      { slot: "infra:clockTower", x: 56, z: -38, yaw: 0, minLevel: 5 },
      { slot: "leisure", x: 56, z: 52, yaw: 0, minLevel: 1 },
      { slot: "infra:stall", x: 0, z: 6, yaw: 0, minLevel: 4 },
    ],
    paths: [
      { pts: [[0, 96], [0, 14]], w: 22, surface: "flagstone" },
    ],
  },
  {
    id: "steampunk-compact-terrace",
    look: "steampunk",
    name: "紧凑红砖民居",
    tags: ["compact-terrace", "homes"],
    size: [230, 200],
    ground: "brick",
    items: [
      { home: true, x: -56, z: 46, yaw: 0, minLevel: 1 },
      { home: true, x: 56, z: 46, yaw: 0, minLevel: 1 },
      { home: true, x: -56, z: -46, yaw: 0, minLevel: 1 },
      { slot: "infra:well", x: 52, z: -44, yaw: 0, minLevel: 2 },
      { slot: "infra:campfire", x: 0, z: 10, yaw: 0, minLevel: 1 },
      { slot: "infra:pen", x: 0, z: -72, yaw: 0, minLevel: 2 },
      { slot: "infra:garden", x: 0, z: 76, yaw: 0, minLevel: 3 },
    ],
    paths: [
      { pts: [[0, 96], [0, -10]], w: 20, surface: "brick" },
    ],
  },
  // ---- Medium & Large templates
  {
    id: "steampunk-factory",
    look: "steampunk",
    name: "红砖蒸汽工厂",
    tags: ["factory", "works"],
    size: [320, 244],
    ground: "cinder",
    items: [
      { model: "brick-factory", x: -64, z: -48, yaw: 0, minLevel: 2 },
      { model: "brick-warehouse", x: 90, z: -52, yaw: 0, minLevel: 1 },
      { slot: "works", x: 70, z: 60, yaw: 0, minLevel: 2 },
      { slot: "station", x: -68, z: 62, yaw: 0, minLevel: 1 },
    ],
    paths: [
      { pts: [[0, 118], [0, -10]], w: 24, surface: "brick" },
      { pts: [[-136, 18], [136, 18]], w: 20, surface: "brick" },
    ],
  },
  {
    id: "steampunk-gasometer-yard",
    look: "steampunk",
    name: "储气罐气站",
    tags: ["gasometer-yard", "storage"],
    size: [320, 240],
    ground: "cinder",
    items: [
      { model: "gasometer", x: -66, z: -32, yaw: 0, minLevel: 3 },
      { model: "brick-warehouse", x: 90, z: -48, yaw: 0, minLevel: 1 },
      { slot: "infra:well", x: -54, z: 70, yaw: 0, minLevel: 2 },
      { slot: "infra:pen", x: 78, z: 66, yaw: 0, minLevel: 2 },
    ],
    paths: [
      { pts: [[0, 116], [0, 16]], w: 22, surface: "brick" },
    ],
  },
  {
    id: "steampunk-tram-plaza",
    look: "steampunk",
    name: "有轨电车广场",
    tags: ["tram-plaza", "civic"],
    size: [300, 224],
    ground: "flagstone",
    items: [
      { model: "tram-stop", x: -54, z: 64, yaw: 0, minLevel: 2 },
      { model: "brick-warehouse", x: -70, z: -50, yaw: 0, minLevel: 1 },
      { slot: "infra:clockTower", x: 78, z: -46, yaw: 0, minLevel: 5 },
      { slot: "leisure", x: 78, z: 62, yaw: 0, minLevel: 1 },
      { slot: "infra:lamp", x: -124, z: 82, yaw: 0, minLevel: 3 },
      { slot: "infra:lamp", x: 124, z: 82, yaw: 0, minLevel: 3 },
    ],
    paths: [
      { pts: [[-142, 18], [142, 18]], w: 24, surface: "brick" },
      { pts: [[0, 108], [0, 18]], w: 24, surface: "flagstone" },
    ],
  },
  {
    id: "steampunk-brick-rowhouses",
    look: "steampunk",
    name: "红砖联排街坊",
    tags: ["brick-rowhouses", "homes"],
    size: [340, 260],
    ground: "brick",
    items: [
      { home: true, x: -88, z: 62, yaw: 0, minLevel: 1 },
      { home: true, x: 88, z: 62, yaw: 0, minLevel: 1 },
      { home: true, x: -88, z: -62, yaw: 0, minLevel: 1 },
      { home: true, x: 88, z: -62, yaw: 0, minLevel: 1 },
      { slot: "infra:campfire", x: 0, z: 70, yaw: 0, minLevel: 1 },
      { slot: "infra:garden", x: 0, z: -70, yaw: 0, minLevel: 3 },
      { slot: "infra:lamp", x: 0, z: 4, yaw: 0, minLevel: 3 },
    ],
    paths: [
      { pts: [[-158, 0], [158, 0]], w: 22, surface: "brick" },
      { pts: [[0, 126], [0, 0]], w: 24, surface: "brick" },
    ],
  },
  {
    id: "steampunk-foundry",
    look: "steampunk",
    name: "蒸汽铸造工坊区",
    tags: ["foundry", "industry"],
    size: [320, 248],
    ground: "cinder",
    items: [
      { model: "foundry", x: -64, z: -44, yaw: 0, minLevel: 4 },
      { model: "brick-warehouse", x: 90, z: -52, yaw: 0, minLevel: 1 },
      { slot: "station", x: -64, z: 64, yaw: 0, minLevel: 1 },
      { slot: "infra:stall", x: 74, z: 64, yaw: 0, minLevel: 4 },
    ],
    paths: [
      { pts: [[0, 120], [0, 14]], w: 24, surface: "brick" },
      { pts: [[-136, 20], [136, 20]], w: 20, surface: "cinder" },
    ],
  },
  {
    id: "steampunk-airship-yard",
    look: "steampunk",
    name: "飞艇系泊场",
    tags: ["airship-yard", "landmark"],
    size: [290, 232],
    ground: "gravel",
    items: [
      { model: "airship-mast", x: -64, z: -44, yaw: 0, minLevel: 5 },
      { model: "brick-warehouse", x: 68, z: -46, yaw: 0, minLevel: 1 },
      { slot: "infra:tallTower", x: 74, z: 58, yaw: 0, minLevel: 6 },
      { slot: "infra:windmill", x: -64, z: 58, yaw: 0, minLevel: 3 },
    ],
    paths: [
      { pts: [[0, 112], [0, 16]], w: 22, surface: "brick" },
    ],
  },
  {
    id: "steampunk-warehouse-row",
    look: "steampunk",
    name: "红砖货栈街区",
    tags: ["warehouse-row", "commercial"],
    size: [300, 240],
    ground: "brick",
    items: [
      { model: "brick-warehouse", x: -74, z: -48, yaw: 0, minLevel: 1 },
      { model: "brick-warehouse", x: 74, z: -48, yaw: 0, minLevel: 2 },
      { model: "tram-stop", x: 0, z: 58, yaw: 0, minLevel: 2 },
      { slot: "infra:lamp", x: -116, z: 76, yaw: 0, minLevel: 3 },
      { slot: "infra:lamp", x: 116, z: 76, yaw: 0, minLevel: 3 },
    ],
    paths: [
      { pts: [[-136, 12], [136, 12]], w: 22, surface: "brick" },
      { pts: [[0, 116], [0, 12]], w: 22, surface: "brick" },
    ],
  },
  {
    id: "steampunk-victorian-park",
    look: "steampunk",
    name: "维多利亚街心花园",
    tags: ["victorian-park", "park"],
    size: [290, 232],
    ground: "grass",
    items: [
      { model: "tram-stop", x: 0, z: 72, yaw: 0, minLevel: 2 },
      { slot: "leisure", x: -66, z: -12, yaw: 0, minLevel: 1 },
      { slot: "infra:garden", x: 66, z: -16, yaw: 0, minLevel: 3 },
      { tree: "round", x: -104, z: -74, minLevel: 1 },
      { tree: "round", x: 104, z: -74, minLevel: 1 },
      { tree: "round", x: 0, z: -86, minLevel: 1 },
      { tree: "shrub", x: -108, z: 54, minLevel: 1 },
      { tree: "shrub", x: 108, z: 54, minLevel: 1 },
    ],
    paths: [
      { pts: [[0, 112], [0, -40]], w: 20, surface: "flagstone" },
    ],
  },
];

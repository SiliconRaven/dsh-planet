// Names and defaults the 自定义 panel shows for the planner's choices (three-free: the client bundle).
// The scene's registries are the truth: test/plan-names.test.js checks these against them
// (scene/plan.js PLAN_OF, scene/coast.js COAST_OF_LOOK, scene/registryIds.js).

export const PLAN_NAMES = { grid: "方格街区", ringGrid: "环路方格", axis: "中轴院落", square: "广场放射", harbor: "港口梯台", organic: "自然生长" };
export const VEHICLE_NAMES = {
  taxi: "自动驾驶出租车", motorcycle: "摩托车", lightRail: "轻轨列车", highSpeedRail: "高速列车",
  ferry: "渡船", helicopter: "直升机", plane: "螺旋桨飞机",
};
export const TRANSIT_STATION_NAMES = {
  taxiStand: "出租车招呼点", motorcycleStop: "摩托停放点", lightRailStation: "高架轻轨站",
  highSpeedRailStation: "高铁站", pier: "渡船码头", helipad: "直升机坪", airport: "小机场",
};
/** The plan each house style lays its town out by (scene/plan.js PLAN_OF). */
export const PLAN_OF_STYLE = {
  cyberpunk: "ringGrid", research: "grid", outpost: "grid",
  chinese: "axis", wafu: "axis",
  medieval: "square", cottage: "square",
  mediterranean: "harbor", nordic: "harbor",
  mushroom: "organic", steampunk: "organic",
};
/** Plans without a main axis: turning them does nothing. */
export const NO_AXIS = new Set(["harbor", "organic"]);

export const COAST_NAMES = { beach: "沙滩", embankment: "石砌驳岸", ironDock: "铁皮码头", moss: "青苔圆石", pier: "木栈桥", rocks: "岩石", seawall: "混凝土海堤" };
/** The coast each house style builds (scene/coast.js COAST_OF_LOOK). */
export const COAST_OF_STYLE = {
  cyberpunk: "seawall", research: "seawall", outpost: "seawall",
  chinese: "embankment", medieval: "embankment", wafu: "rocks",
  nordic: "pier", cottage: "beach", mediterranean: "beach",
  steampunk: "ironDock", mushroom: "moss",
};

/** The style's own buildings (scene/fillers.js), by id. */
export const FILLER_NAMES = {
  bakery: "面包店", "clock-tower": "市镇钟楼", florist: "花店", "bench-gazebo": "长椅凉亭",
  "chapel-belfry": "白墙钟楼教堂", "grape-pergola": "葡萄架", "harbour-lighthouse": "港口灯塔", "fish-market": "鱼市",
  boathouse: "船屋", sauna: "桑拿小屋", longhouse: "长屋", "stockfish-racks": "晾鱼架",
  paifang: "牌坊", "courtyard-pavilion": "四角亭", "bell-tower": "钟楼", "moon-gate": "院墙月洞门", "waterside-gallery": "江南水阁",
  torii: "鸟居", teahouse: "茶屋", "stone-lantern-walk": "石灯笼参道", "small-shrine": "小神社",
  tavern: "酒馆", smithy: "铁匠铺", "market-stalls": "集市摊", "curtain-wall": "城墙与角楼",
  cathedral: "哥特大教堂", chapel: "小礼拜堂", "castle-keep": "城堡主楼", "castle-tower": "城堡圆塔", "castle-wall": "城墙段", "castle-gate": "城门楼", guildhall: "行会厅", "town-well": "广场井",
  neonStorefront: "霓虹面铺", capsuleApartments: "胶囊公寓楼", holoBillboard: "全息广告塔", arcadeHall: "街机厅", skybridge: "空中连廊",
  terracedMegablock: "退台巨构公寓", haloSpire: "环冠云塔", splitCrownTowers: "双脊联塔",
  lanternNightMarket: "灯串夜市", bladeSignAlley: "悬牌商巷", maglevPlatform: "高架轻轨站", vendingNook: "自贩机巷口",
  neonArcadeShops: "霓虹骑楼商铺", cornerScreenMall: "转角屏幕商场", beaconSpire: "天际信标塔",
  labBuilding: "实验楼", radarStation: "雷达站", geodesicGreenhouse: "网壳温室", weatherMast: "气象塔",
  fieldInstrumentCase: "野外仪器箱", antennaArray: "双架天线阵", specimenColdFrame: "样品育苗温室",
  warehouse: "锯齿顶仓库", oilTanks: "储油罐组", containerStack: "集装箱堆场", harbourCrane: "港口吊塔",
  drumPallet: "油桶托盘", containerOffice: "集装箱值班室", cranePedestal: "塔吊基座",
  foundry: "锯齿顶铸造厂", gearHall: "传动齿轮塔", mooringMast: "飞艇系留塔", oreTram: "轨道矿车",
  capPavilion: "菌盖凉亭", hollowTree: "树洞屋", lanternGrove: "萤灯小径",
  "olive-press": "橄榄油坊", "seaside-cafe": "海边咖啡馆", dovecote: "白鸽塔",
  pumpHouse: "蒸汽泵房", clockShop: "齿轮钟表铺", steamTanks: "储汽罐",
  acornGranary: "橡果粮仓", snailHouse: "蜗牛壳屋", beeSkep: "蜂巢蜜屋",
  "factory-hall": "锯齿顶厂房", "silo-cluster": "筒仓群", "tank-farm": "储罐区", "pipe-rack": "管廊",
  smokestack: "高烟囱", "container-stack": "集装箱堆", "gantry-crane": "龙门吊", "chain-fence": "铁丝网围栏",
  "power-pylon": "输电塔", "cooling-tower": "冷却塔", "control-room": "控制室",
  "brick-factory": "红砖工厂", gasometer: "储气柜", "brick-warehouse": "砖砌仓库", "tram-stop": "有轨电车站",
  "airship-mast": "飞艇系泊铁塔", "canal-bridge": "运河铁桥",
};

/** The style's leisure places (scene/leisure.js), by id. */
export const LEISURE_NAMES = {
  "arcade-cabinet": "霓虹街机", "go-table": "围棋桌",
  "tea-table": "和风茶座", "coffee-machine": "咖啡角", "basketball-hoop": "投篮架",
  "tavern-toast-table": "酒馆举杯桌", "village-picnic": "草地野餐", "beach-lounger": "海边躺椅",
  "sauna-door-bench": "桑拿门廊", "clockwork-bench": "齿轮玩具台", "chanterelle-patch": "采蘑菇",
  "vr-station": "虚拟现实站", "chess-club": "国际象棋桌", "container-perch": "集装箱休息台",
  "tea-pavilion": "中式茶亭", "sakura-bench": "樱花长椅", "gear-orrery": "齿轮星象仪",
  "archery-target": "射箭靶", "newspaper-bench": "读报长椅", "guitar-corner": "吉他角",
  "woodcutting-block": "劈柴台", "firefly-seat": "萤火虫座席", "bridge-rail": "池边观鱼平台",
};

export const PLAZA_NAMES = { small: "小", normal: "标准", big: "大" };

/** The island silhouettes (scene/terrain.js SILHOUETTES). */
export const SHAPE_NAMES = { round: "圆", oval: "长条", kidney: "月牙", peanut: "花生", clover: "三瓣", tail: "带尾巴", ragged: "峡湾" };

/** How an island grows when it levels up (blueprint.growth). */
export const GROWTH_OPTIONS = [
  { id: "style", label: "跟着风格", short: "跟风格", title: "升级时按岛的风格照常新增自带建筑、休闲设施和解锁物" },
  { id: "preset", label: "只用预设里有的", short: "按预设长", title: "升级时只从这套预设用到的种类里挑，不冒出别的建筑或设施" },
  { id: "homes", label: "只多盖房子", short: "只盖房", title: "升级时不再自动加自带建筑、休闲设施和解锁物，只按对话数多盖房子" },
];
export const GROWTH_NAMES = Object.freeze(Object.fromEntries(GROWTH_OPTIONS.map((o) => [o.id, o.label])));
export const GROWTH_BADGES = Object.freeze(Object.fromEntries(GROWTH_OPTIONS.map((o) => [o.id, o.short])));

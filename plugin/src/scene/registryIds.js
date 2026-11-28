// The catalog can publish the model registries before the scene bundle loads.
// blueprint-catalog.test.js checks these lists against the models that use them.
export const FILLER_IDS = {
  chinese: ["bell-tower", "courtyard-pavilion", "moon-gate", "paifang", "waterside-gallery"],
  cottage: ["bakery", "bench-gazebo", "clock-tower", "florist"],
  cyberpunk: ["arcadeHall", "beaconSpire", "bladeSignAlley", "capsuleApartments", "cornerScreenMall", "haloSpire", "holoBillboard", "lanternNightMarket", "maglevPlatform", "neonArcadeShops", "neonStorefront", "skybridge", "splitCrownTowers", "terracedMegablock", "vendingNook"],
  medieval: ["curtain-wall", "market-stalls", "smithy", "tavern", "cathedral", "chapel", "castle-keep", "castle-tower", "castle-wall", "castle-gate", "guildhall", "town-well"],
  mediterranean: ["chapel-belfry", "dovecote", "fish-market", "grape-pergola", "harbour-lighthouse", "olive-press", "seaside-cafe"],
  mushroom: ["acornGranary", "beeSkep", "capPavilion", "hollowTree", "lanternGrove", "snailHouse"],
  nordic: ["boathouse", "longhouse", "sauna", "stockfish-racks"],
  outpost: ["containerOffice", "containerStack", "cranePedestal", "drumPallet", "harbourCrane", "oilTanks", "warehouse",
    "factory-hall", "silo-cluster", "tank-farm", "pipe-rack", "smokestack", "container-stack", "gantry-crane", "chain-fence", "power-pylon", "cooling-tower", "control-room"],
  research: ["antennaArray", "fieldInstrumentCase", "geodesicGreenhouse", "labBuilding", "radarStation", "specimenColdFrame", "weatherMast"],
  steampunk: ["clockShop", "foundry", "gearHall", "mooringMast", "oreTram", "pumpHouse", "steamTanks", "brick-factory", "gasometer", "brick-warehouse", "tram-stop", "airship-mast", "canal-bridge"],
  wafu: ["small-shrine", "stone-lantern-walk", "teahouse", "torii"],
};

export const LEISURE_IDS = {
  chinese: ["bridge-rail", "go-table", "tea-pavilion"],
  cottage: ["newspaper-bench", "village-picnic"],
  cyberpunk: ["arcade-cabinet", "vr-station"],
  medieval: ["archery-target", "tavern-toast-table"],
  mediterranean: ["beach-lounger", "guitar-corner"],
  mushroom: ["chanterelle-patch", "firefly-seat"],
  nordic: ["sauna-door-bench", "woodcutting-block"],
  outpost: ["basketball-hoop", "container-perch"],
  research: ["chess-club", "coffee-machine"],
  steampunk: ["clockwork-bench", "gear-orrery"],
  wafu: ["sakura-bench", "tea-table"],
};

export const COAST_IDS = ["beach", "embankment", "ironDock", "moss", "pier", "rocks", "seawall"];
export const PLAN_IDS = ["axis", "grid", "harbor", "organic", "ringGrid", "square"];

// The travel planner's mode and stop kind can directly select a transport model.
export const VEHICLE_IDS = ["taxi", "motorcycle", "lightRail", "highSpeedRail", "ferry", "helicopter", "plane"];
export const STATION_IDS = ["taxiStand", "motorcycleStop", "lightRailStation", "highSpeedRailStation", "pier", "helipad", "airport"];

import { Box3, Quaternion, Vector3 } from "three";
import { createCharacterLayer } from "../src/scene/characters/index.js";
import { VEHICLE_NAMES, TRANSIT_STATION_NAMES } from "../src/client/planNames.js";
import { STATION_IDS, VEHICLE_IDS } from "../src/scene/registryIds.js";
import { buildTrack, buildTransitStation, buildVehicle, MOTORCYCLE_RIDER } from "../src/scene/vehicles.js";
import { createModelStudio } from "./model-studio.js";

const q = new URLSearchParams(location.search);
const selected = q.get("id"), night = q.get("night") === "1", low = q.get("low") === "1";
const look = q.get("look") ?? "modern", roof = q.get("roof") === "1";
const names = { ...VEHICLE_NAMES, ...TRANSIT_STATION_NAMES, straight: "直轨构件", curve: "弯轨构件" };
const main = document.querySelector("main"), nav = main.querySelector("nav");
document.documentElement.classList.toggle("night", night);
main.classList.toggle("single", !!selected);
function url(patch) {
  const next = new URLSearchParams(q);
  for (const [key, v] of Object.entries(patch)) {
    if (v == null) next.delete(key);
    else next.set(key, v);
  }
  return "?" + next;
}
function link(label, patch) {
  const a = document.createElement("a");
  a.textContent = label;
  a.href = url(patch);
  nav.append(a);
}
if (selected) link("全部模型", { id: null, roof: null, docked: null, look: look === "chinese" ? null : look });
link(night ? "切到白天" : "切到夜晚", { night: night ? null : 1 });
link(low ? "显示近模" : "显示远模", { low: low ? null : 1 });
const styles = document.createElement("select");
styles.setAttribute("aria-label", "模型风格");
for (const [value, label] of [["modern", "现代配色"], ["cyberpunk", "赛博朋克"], ["chinese", "江南乌篷船"]]) {
  styles.add(new Option(label, value, false, value === look));
}
styles.onchange = () => location.assign(url({ look: styles.value, id: styles.value === "chinese" ? "ferry" : selected }));
nav.append(styles);
if (selected === "helipad") link(roof ? "查看地面版" : "查看屋顶版", { roof: roof ? null : 1 });
const trainFor = { lightRailStation: "lightRail", highSpeedRailStation: "highSpeedRail" };
if (Object.hasOwn(trainFor, selected)) link(q.has("docked") ? "仅看车站" : "列车靠站", { docked: q.has("docked") ? null : 1 });

const studio = createModelStudio({ night, width: selected ? 1232 : 560, height: selected ? 704 : 280 });
function addFigures(group, spots, riding) {
  const levels = new Map();
  const layer = createCharacterLayer({ scene: group, capacity: spots.length, frameOf: id => levels.get(id) });
  if (riding) layer.setAnims(MOTORCYCLE_RIDER.clip);
  layer.setLight(night ? { r: .61, g: .69, b: .85 } : { r: 1, g: 1, b: 1 });
  const people = spots.map(([x, y, z, pose], i) => {
    const id = "scale-" + i;
    levels.set(id, { position: new Vector3(), quaternion: new Quaternion(), groundY: y, waterY: -.05 });
    return { id, islandId: id, target: [x, z], facing: pose === "sit" ? 0 : .4, pose: pose ?? "stand", prop: null, scale: 36 / 45.6, sub: false, tint: i ? 0x506d93 : 0xb85f44 };
  });
  layer.setPeople(people);
  layer.update(0, 0);
  layer.update(1.2, 1 / 30);
  return () => layer.dispose();
}
const views = {
  taxi: [1, .65, 1.23], motorcycle: [1, .42, .75], lightRail: [1, .54, .74], highSpeedRail: [1, .55, .71],
  ferry: [1, .7, .87], helicopter: [1, .55, 1.05], plane: [.8, .72, 1.05], lightRailStation: [-.98, .7, .75],
  highSpeedRailStation: [-.97, .73, .82], airport: [.85, 1.08, .62], helipad: [.55, .92, 1]
};
function card(id, build) {
  const article = document.createElement("article"), a = document.createElement(selected ? "div" : "a"), img = new Image(), label = document.createElement("div");
  a.className = "tile";
  if (!selected) a.href = url({ id });
  label.className = "label";
  const title = document.createElement("b"), meta = document.createElement("small");
  title.textContent = names[id];
  img.alt = names[id] + "与人物比例";
  img.src = studio.renderLayout([], views[id] ?? [.72, .66, 1], (group, materials) => {
    const options = { materials, look, low, roof }, model = build(id, options);
    group.add(model);
    const box = new Box3().setFromObject(model, true), size = box.getSize(new Vector3());
    meta.textContent = size.toArray().map(v => Math.round(v * 1000)).join(" × ") + " mm";
    const x = box.max.x + .022, z = box.min.z + size.z * .23;
    const spots = [[x, 0, z]];
    if (id === "motorcycle" || (selected && (id === "ferry" || id === "helicopter"))) {
      const seat = model.userData.seats[0];
      spots.push([seat[0], id === "motorcycle" ? MOTORCYCLE_RIDER.footY : seat[1], seat[2], "sit"]);
    }
    if (id === "lightRailStation") spots[0] = [.044, .058, .067];
    if (id === "highSpeedRailStation") spots[0] = [.055, .022, .094];
    if (q.has("docked") && Object.hasOwn(trainFor, id)) {
      const train = buildVehicle(trainFor[id], options);
      train.position.y = id === "lightRailStation" ? .040 : .004;
      model.add(train);
    }
    const cleanFigures = addFigures(group, spots, id === "motorcycle");
    return () => {
      cleanFigures();
      model.traverse(n => { if (n.isMesh) n.geometry.dispose(); });
      group.remove(model);
    };
  });
  label.append(title, meta);
  a.append(img, label);
  article.append(a);
  return article;
}
try {
  for (const [label, ids, build] of [["交通工具", VEHICLE_IDS, buildVehicle], ["站点", STATION_IDS, buildTransitStation], ["可拼接轨道", ["straight", "curve"], buildTrack]]) {
    const visible = selected ? ids.filter(id => id === selected) : ids;
    if (!visible.length) continue;
    const section = document.createElement("section"), h = document.createElement("h2"), grid = document.createElement("div");
    section.className = "collection";
    h.textContent = label;
    grid.className = "grid";
    for (const id of visible) grid.append(card(id, build));
    section.append(h, grid);
    document.querySelector("#sheet").append(section);
  }
  await Promise.all(Array.from(main.querySelectorAll("img"), img => img.decode()));
  main.dataset.ready = "true";
} finally { studio.dispose(); }

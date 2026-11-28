import { Quaternion, Vector3 } from "three";
import { createCharacterLayer } from "../src/scene/characters/index.js";
import { COAST, COAST_OF_LOOK } from "../src/scene/coast.js";
import { MAT } from "../src/scene/geo.js";
import { LEISURE } from "../src/scene/leisure.js";
import { HOUSE_STYLES, PALETTES } from "../src/shared/styles.js";
import { mulberry32 } from "../src/scene/util.js";
import { createModelStudio } from "./model-studio.js";

const leisureNames = {
  "arcade-cabinet": "霓虹街机", "go-table": "围棋桌",
  "tea-table": "和风茶座", "coffee-machine": "咖啡角", "basketball-hoop": "投篮架",
  "tavern-toast-table": "酒馆举杯桌", "village-picnic": "草地野餐", "beach-lounger": "海边躺椅",
  "sauna-door-bench": "桑拿门廊", "clockwork-bench": "齿轮玩具台", "chanterelle-patch": "采蘑菇",
};
const secondLeisureNames = {
  "vr-station": "虚拟现实站", "chess-club": "国际象棋桌", "container-perch": "集装箱休息台",
  "tea-pavilion": "中式茶亭", "sakura-bench": "樱花长椅", "gear-orrery": "齿轮星象仪",
  "archery-target": "射箭靶", "newspaper-bench": "读报长椅", "guitar-corner": "吉他角",
  "woodcutting-block": "劈柴台", "firefly-seat": "萤火虫座席", "bridge-rail": "池边观鱼平台",
};
// Views favor the active hand and keep the player's face clear of the facility.
const leisureViews = {
  "arcade-cabinet": [-1, .49, -.38], "go-table": [1, .60, .23],
  "bridge-rail": [.72, .80, 1], "tea-table": [-1, .48, .28],
  "coffee-machine": [-1, .49, -.36], "basketball-hoop": [-.88, .46, -.52],
  "tavern-toast-table": [.82, .56, 1], "beach-lounger": [.36, .59, 1],
  "clockwork-bench": [1, .50, -.26], "chanterelle-patch": [-.86, .63, -1],
  "vr-station": [.82, .50, 1], "chess-club": [1, 1.05, 0], "container-perch": [.78, .53, 1],
  "tea-pavilion": [-.72, .38, 1], "sakura-bench": [-.68, .49, 1], "gear-orrery": [-.94, .73, .56],
  "archery-target": [.90, .50, 1], "newspaper-bench": [.56, .58, 1], "guitar-corner": [.2, 1.7, .8],
  "woodcutting-block": [1, .52, .18], "firefly-seat": [.65, .52, 1],
};
// The rig seeds its animation phase from the ID. These snapshots catch the
// chess reach and both raised mugs while keeping each person's usual pose.
const leisureTimes = {
  "go-table": 3.6, "tea-table": .9, "coffee-machine": 4.7, "basketball-hoop": .75,
  "tavern-toast-table": 11.6, "chanterelle-patch": 3.6,
  "vr-station": .8, "chess-club": 3.6, "bridge-rail": 1.6, "tea-pavilion": .9,
  "gear-orrery": 6.3, "newspaper-bench": 1.28, "woodcutting-block": .84, "firefly-seat": 2.65,
};

const coastNames = {
  seawall: "混凝土海堤", embankment: "石砌驳岸", rocks: "岩石松岸", pier: "木栈桥",
  beach: "沙滩与礁石", ironDock: "铆钉铁码头", moss: "苔藓石岸", jiangnan: "江南岸阶",
};
const coastLook = {
  seawall: "cyberpunk", embankment: "medieval", rocks: "wafu", pier: "nordic", beach: "mediterranean", ironDock: "steampunk", moss: "mushroom",
};

const query = new URLSearchParams(location.search);
const kind = query.get("kind") === "coast" ? "coast" : "leisure";
const selected = query.get("id");
const secondSet = kind === "leisure" && query.get("set") === "second";
const main = document.querySelector("main");
const sheet = document.querySelector("#sheet");
main.classList.toggle("coast", kind === "coast");
main.classList.toggle("single", Boolean(selected));
main.querySelector("h1").textContent = kind === "coast" ? "岸段图鉴" : "休闲设施图鉴";
main.querySelector(`nav a[href="?kind=${kind}"]`).setAttribute("aria-current", "page");

function card(id, name, style) {
  const article = document.createElement("article");
  article.dataset.id = id;
  const label = document.createElement("div"), h2 = document.createElement("h2");
  const link = document.createElement("a"), detail = document.createElement("p");
  link.href = `?kind=${kind}&id=${encodeURIComponent(id)}`;
  link.textContent = name;
  detail.textContent = style;
  h2.append(link);
  label.className = "label";
  label.append(h2, detail);
  return { article, label };
}

function image(src, alt, view, caption) {
  const figure = document.createElement("figure"), img = new Image();
  img.src = src;
  img.alt = alt;
  img.dataset.view = view;
  figure.append(img);
  if (caption) {
    const text = document.createElement("figcaption");
    text.textContent = caption;
    figure.append(text);
  }
  return figure;
}

function peopleAt(group, facility) {
  const count = facility.pair ? 2 : 1;
  const slots = facility.slots.slice(0, count);
  if (slots.length !== count || slots.some((slot) => slot.length !== 3 || !slot.every(Number.isFinite))) {
    throw new Error(`Invalid leisure slots for ${facility.id}`);
  }
  const waterY = facility.id === "bridge-rail" ? -.0085 : -.045;
  const frame = { position: new Vector3(), quaternion: new Quaternion(), groundY: 0, waterY };
  const layer = createCharacterLayer({ scene: group, capacity: count, frameOf: () => frame });
  layer.setPeople(slots.map(([x, z, yaw], i) => ({
    id: i === 1 && facility.pose === "drink" ? "toast-partner-10" : `studio-${i}`,
    islandId: facility.id, target: [x * .001, z * .001], facing: yaw,
    pose: facility.pose, prop: facility.prop, scale: 1, sub: false, tint: [0x5278ac, 0xb25b52][i],
  })));
  layer.update(0, 0);
  const t = leisureTimes[facility.id] ?? 1.25;
  layer.update(t, 1 / 30);
  if (layer.positions().some((person) =>
    !person.visible || person.walking || person.pose !== facility.pose || person.prop !== facility.prop
    || ![person.x, person.y, person.z].every(Number.isFinite))) {
    layer.dispose();
    throw new Error(`Could not stage the requested character pose for ${facility.id}`);
  }
  return () => layer.dispose();
}

function pondBackdrop(P) {
  // Preview the shoreline in front of the deck. The model puts fish just above this surface.
  P.box(39.7, 8.45, 2.1, 0, -4.275, 24, 0x969f91, { mat: MAT.stone, hull: false });
  P.box(65, .45, 37, 0, -8.725, 43.5, 0xffffff, {
    mat: MAT.pond, uv: (_x, _y, z) => [(z - .025) / .037, 0], hull: false,
  });
}

function renderLeisure(studio) {
  for (const [look, info] of Object.entries(HOUSE_STYLES)) {
    for (const [index, facility] of (LEISURE[look] ?? []).entries()) {
      const { id, build } = facility;
      if (selected && selected !== id) continue;
      if (secondSet && !Object.hasOwn(secondLeisureNames, id)) continue;
      const name = secondLeisureNames[id] ?? leisureNames[id] ?? id;
      const style = id === "bridge-rail" ? "江南水乡" : info.name;
      const { article, label } = card(id, name, facility.pair ? `${style} · 双人` : style);
      const ctx = { look, biome: id === "bridge-rail" ? "jiangnan" : "meadow", pal: PALETTES[look][0], level: 6, variant: 0, snow: false, rnd: mulberry32(index + 1) };
      const placements = [{ build, ctx }];
      if (id === "bridge-rail") placements.unshift({ build: pondBackdrop });
      const src = studio.renderLayout(placements, leisureViews[id] ?? [.63, .52, 1], (group) => peopleAt(group, facility));
      article.dataset.people = facility.pair ? "2" : "1";
      article.dataset.pose = facility.pose;
      article.append(image(src, `${style} · ${name}`, "facility"), label);
      sheet.append(article);
    }
  }
}

const shoreTop = 14; // millimetres above Y=0, the same for both staging layouts.
function shoreLayout(kind, look, corner, jiangnan = false) {
  const endpoints = corner ? [[-50, 16], [0, 0], [50, 16]] : [[-52, 0], [52, 0]];
  const headings = endpoints.slice(1).map(([x, z], i) => Math.atan2(z - endpoints[i][1], x - endpoints[i][0]));
  const parts = [{ build(P) { P.box(116, 1.1, 55, 0, -.55, -4.5, 0x88b7bd, { hull: false }); } }];
  for (let i = 1; i < endpoints.length; i++) {
    const [ax, az] = endpoints[i - 1], [bx, bz] = endpoints[i];
    const length = Math.hypot(bx - ax, bz - az);
    const ctx = {
      look, biome: jiangnan ? "jiangnan" : "meadow", pal: PALETTES[look][0],
      top: shoreTop, variant: i - 1, rnd: mulberry32(i),
      startTurn: i > 1 ? headings[i - 1] - headings[i - 2] : 0,
      endTurn: i < headings.length ? headings[i] - headings[i - 1] : 0,
    };
    parts.push({
      build: (P) => COAST[kind].segment(P, ctx, length),
      x: (ax + bx) / 2, z: (az + bz) / 2, yaw: -headings[i - 1],
    });
  }
  return parts;
}

function renderCoasts(studio) {
  const sections = Object.keys(COAST).map((id) => ({ id, kind: id, look: coastLook[id] }));
  sections.push({ id: "jiangnan", kind: "embankment", look: "chinese" });
  for (const { id, kind, look } of sections) {
    if (selected && selected !== id) continue;
    const jiangnan = id === "jiangnan", name = coastNames[id] ?? id;
    const styles = jiangnan ? "江南水乡" : Object.entries(COAST_OF_LOOK).filter(([, value]) => value === kind)
      .map(([look]) => HOUSE_STYLES[look]?.name ?? look).join("、");
    const { article, label } = card(id, name, styles);
    const views = document.createElement("div");
    views.className = "views";
    for (const [view, caption] of [["straight", "直段"], ["corner", "转角"]]) {
      if (jiangnan && view === "corner") break;
      const corner = view === "corner";
      const src = studio.renderLayout(shoreLayout(kind, look, corner, jiangnan), corner ? [-.48, .65, -1] : [-.36, .51, -1]);
      views.append(image(src, `${name} · ${caption}`, view, caption));
    }
    article.append(label, views);
    sheet.append(article);
  }
}

const studio = createModelStudio({
  width: selected ? 1120 : 570, height: selected ? 744 : 374,
  keyLight: kind === "coast" ? [-.23, .46, -.29] : undefined,
  fillLight: kind === "leisure" ? 1.2 : 0,
});
try {
  if (kind === "coast") renderCoasts(studio); else renderLeisure(studio);
  if (!sheet.children.length) {
    const message = document.createElement("p");
    message.id = "message";
    message.textContent = "图鉴里没有这个模型。";
    sheet.append(message);
  }
  await Promise.all(Array.from(sheet.querySelectorAll("img"), (img) => img.decode()));
  main.dataset.ready = "true";
} finally {
  studio.dispose();
}

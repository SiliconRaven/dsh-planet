// The level unlocks (src/scene/infra.js) of one house style side by side, a person beside each for scale.
// (Sizes and triangles are the model's own; windmill sails and other movers are drawn but not counted.)
//   ?look=<style>  ?night=1  ?low=1 (the overview model)  ?pal=<palette index>  ?snow=1  ?kind=<kind> (one, large)
import { AdditiveBlending, Box3, Mesh, MeshBasicMaterial, Quaternion, SphereGeometry, Vector3 } from "three";
import { createCharacterLayer } from "../src/scene/characters/index.js";
import { createLookUniforms } from "../src/scene/characters/materials.js";
import { MOVER_PARTS } from "../src/scene/extras.js";
import { mergeParts, triCount } from "../src/scene/geo.js";
import { INFRA, infraFor, infraNone } from "../src/scene/infra.js";
import { makeKit } from "../src/scene/kit.js";
import { makeScale } from "../src/scene/scale.js";
import { outlineMaterial, worldUniforms } from "../src/scene/toon.js";
import { mulberry32 } from "../src/scene/util.js";
import { HOUSE_STYLES, PALETTES } from "../src/shared/styles.js";
import { createModelStudio } from "./model-studio.js";

export const KINDS = [
  ["campfire", "篝火", 1], ["well", "水井", 2], ["pen", "畜栏", 2], ["garden", "菜园", 3],
  ["lamp", "路灯", 3], ["windmill", "地标（风车位）", 3], ["stall", "集市摊", 4], ["fountain", "广场喷泉", 4],
  ["clockTower", "钟楼", 5], ["lighthouse", "灯塔", 5], ["tallTower", "高塔", 6], ["crane", "港口吊机", 6],
];
const q = new URLSearchParams(location.search);
const look = HOUSE_STYLES[q.get("look")] ? q.get("look") : "cottage";
const night = q.get("night") === "1", low = q.get("low") === "1", snow = q.get("snow") === "1", only = q.get("kind");
const palI = Math.max(0, Number(q.get("pal") ?? 0)) % PALETTES[look].length;
const hex = (s) => parseInt(String(s).replace("#", ""), 16);
const pal = Object.fromEntries(Object.entries(PALETTES[look][palI]).map(([k, v]) => [k, k === "name" ? v : hex(v)]));
const S = makeScale();
document.documentElement.classList.toggle("night", night);

// ---------------------------------------------------------------- controls
const nav = document.querySelector("nav");
const url = (patch) => {
  const next = new URLSearchParams(q);
  for (const [k, v] of Object.entries(patch)) v == null ? next.delete(k) : next.set(k, v);
  return "?" + next;
};
const select = (label, options, value, onchange) => {
  const s = document.createElement("select");
  s.setAttribute("aria-label", label);
  for (const [v, text] of options) s.add(new Option(text, v, false, String(v) === String(value)));
  s.onchange = () => onchange(s.value);
  nav.append(s);
};
const link = (text, patch) => { const a = document.createElement("a"); a.textContent = text; a.href = url(patch); nav.append(a); };
select("房屋风格", Object.entries(HOUSE_STYLES).map(([id, s]) => [id, s.name + (INFRA[id] ? "" : "（默认设施）")]), look, (v) => location.assign(url({ look: v, pal: null })));
select("配色", PALETTES[look].map((p, i) => [i, p.name]), palI, (v) => location.assign(url({ pal: v })));
link(night ? "切到白天" : "切到夜晚", { night: night ? null : 1 });
link(low ? "显示近模" : "显示远模", { low: low ? null : 1 });
link(snow ? "去掉积雪" : "雪原积雪", { snow: snow ? null : 1 });
if (only) link("全部 12 种", { kind: null });

// ---------------------------------------------------------------- building one
const ctx = (kind, lowModel) => ({
  rnd: mulberry32(lowModel ? 24 : 7), pal, roofC: pal.roof, accent: pal.accent, low: lowModel, snow, seed: 7,
  p: { kind, x: 0, z: 0, yaw: 0, rad: 0.02, w: 0.056, d: 0.04 }, reach: 0.05,
});
/** build `kind` of style `lk` into fresh lists: { out, result } */
function build(lk, kind, lowModel) {
  const out = lowModel ? { toon: [], glass: [] } : { toon: [], hull: [], lines: [], glass: [] };
  const kit = makeKit(out), fn = infraFor(lk, kind);
  const result = fn(kit, S, ctx(kind, lowModel)) ?? {};
  kit.flush();
  return { out, result };
}
/** the moving parts the engine adds (windmill sails on the hub, movers), posed once: preview only, not counted */
function addMovers(out, result) {
  const kit = makeKit(out);
  const parts = (result.hub ? [{ type: "sails", x: result.hub[0], y: result.hub[1], z: result.hub[2] }] : []).concat(result.movers ?? []);
  for (const m of parts) {
    if (!MOVER_PARTS[m.type]) continue;
    MOVER_PARTS[m.type](kit, S);
    kit.flush(m.x, m.y, m.z, m.yaw ?? 0);
  }
}
const tris = (out) => [...out.toon, ...(out.hull ?? []), ...out.glass].reduce((n, g) => n + triCount(g), 0);
const count = (lk, kind, lowModel) => { const { out } = build(lk, kind, lowModel); const n = tris(out); for (const g of [...out.toon, ...(out.hull ?? []), ...out.glass]) g.dispose(); return n; };

const W = worldUniforms(createLookUniforms());
W.uHazeK.value = 0;
W.uNightK.value = night ? 1 : 0;
if (night) W.uLight.value.setRGB(0.31, 0.36, 0.53);
const outline = outlineMaterial(W);
const studio = createModelStudio({ night, width: only ? 1100 : 640, height: only ? 825 : 480 });
outline.userData.uni.uResY.value = only ? 825 : 480;
const halo = new MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.5, blending: AdditiveBlending, depthWrite: false });

function addFigure(group, [x, y, z]) {
  const levels = new Map([["scale", { position: new Vector3(), quaternion: new Quaternion(), groundY: y, waterY: -0.05 }]]);
  const layer = createCharacterLayer({ scene: group, capacity: 1, frameOf: (id) => levels.get(id) });
  layer.setLight(night ? { r: 0.61, g: 0.69, b: 0.85 } : { r: 1, g: 1, b: 1 });
  layer.setPeople([{ id: "scale", islandId: "scale", target: [x, z], facing: -0.5, pose: "stand", prop: null, scale: 36 / 45.6, sub: false, tint: 0xb85f44 }]);
  layer.update(0, 0);
  layer.update(1.2, 1 / 30);
  return () => layer.dispose();
}

function card(kind, name, level) {
  const article = document.createElement("article");
  article.dataset.kind = kind;
  const label = document.createElement("div"), title = document.createElement("b"), meta = document.createElement("small");
  label.className = "label";
  title.textContent = `Lv${level} ${name}`;
  if (infraNone(look, kind)) {
    const none = document.createElement("div");
    none.className = "none";
    none.textContent = "本风格没有这种设施（null）";
    article.append(none);
    meta.textContent = kind;
    label.append(title, meta);
    article.append(label);
    return article;
  }
  const own = !!INFRA[look]?.[kind];
  const tag = document.createElement("span");
  tag.className = "tag";
  tag.textContent = own ? kind : "默认模型";
  title.append(tag);
  const near = count(look, kind, false), far = count(look, kind, true);
  const budget = [count("default", kind, false), count("default", kind, true)].map((n) => Math.floor(n * 1.5));
  const img = new Image();
  img.alt = `${HOUSE_STYLES[look].name} · ${name}`;
  img.src = studio.renderLayout([], [0.62, 0.5, 1], (group, mats) => {
    const { out, result } = build(look, kind, low);
    const moving = { toon: [], hull: [], glass: [] };
    if (!low) addMovers(moving, result);
    const meshes = [], movers = [];
    for (const [list, mat, into] of [[out.toon, mats.toon, meshes], [out.hull ?? [], outline, meshes], [out.glass, mats.glass, meshes], [moving.toon, mats.toon, movers], [moving.hull, outline, movers], [moving.glass, mats.glass, movers]]) {
      const geo = mergeParts(list);
      if (!geo) continue;
      if (mat === mats.toon) geo.setAttribute("aLocal", geo.attributes.position);
      const mesh = new Mesh(geo, mat);
      mesh.castShadow = mesh.receiveShadow = mat === mats.toon;
      into.push(mesh);
      group.add(mesh);
    }
    if (night && result.light) {
      const m = new Mesh(new SphereGeometry(0.0045, 12, 8), halo);
      m.position.set(...result.light);
      meshes.push(m);
      group.add(m);
    }
    const box = new Box3();
    for (const m of meshes) box.expandByObject(m);
    const size = box.getSize(new Vector3());
    meta.textContent = `${size.x * 1000 | 0} × ${size.z * 1000 | 0} × ${box.max.y * 1000 | 0} · △ ${near} / ${far}`;
    if (near > budget[0] || far > budget[1]) {
      const warn = document.createElement("span");
      warn.className = "tag warn";
      warn.textContent = `超预算 ${budget[0]}/${budget[1]}`;
      title.append(warn);
    }
    const clean = addFigure(group, [box.max.x + 0.014, 0, Math.min(box.max.z, 0.02) - 0.004]);
    return () => {
      clean();
      for (const m of [...meshes, ...movers]) { group.remove(m); m.geometry.dispose(); }
    };
  });
  label.append(title, meta);
  article.append(img, label);
  return article;
}

const sheet = document.querySelector("#sheet");
if (only) sheet.style.gridTemplateColumns = "minmax(0,1fr)";
try {
  for (const [kind, name, level] of KINDS) if (!only || only === kind) sheet.append(card(kind, name, level));
  await Promise.all(Array.from(sheet.querySelectorAll("img"), (img) => img.decode()));
} finally {
  studio.dispose();
  outline.dispose();
}
document.querySelector("main").dataset.ready = "true";

import {
  Euler, LatheGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, Vector2, Vector3,
} from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { assetFootprint, blocksToGeometry, loadGlbAsset } from "../src/scene/customAssets.js";
import { createModelStudio } from "./model-studio.js";

const part = (shape, size, pos, color, mat = "toon", rot = [0, 0, 0]) => ({ shape, size, pos, color, mat, rot });
const block = (...args) => part("box", ...args);
const column = (...args) => part("cyl", ...args);
const ellipsoid = (...args) => part("sphere", ...args);

// Aim a block's local Y axis from one authored point at another. Cone tips point at the second end.
function link(shape, from, to, w, d, color, mat = "toon") {
  const a = new Vector3(...from), b = new Vector3(...to), axis = b.clone().sub(a);
  const length = axis.length(), mid = a.lerp(b, .5);
  const rot = new Euler().setFromQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis.normalize()));
  return part(shape, [w, length, d], mid.toArray(), color, mat, [rot.x, rot.y, rot.z]);
}

function planetLightbox() {
  const frame = "#385056", shade = "#233239", brass = "#c99158", amber = "#ffc47e", mint = "#82eadb";
  const parts = [
    block([24, 1.6, 13], [0, .8, 0], shade), block([21, 2.3, 10.5], [0, 2.55, 0], frame),
    column([7, 1.25, 7], [0, 4.2, 0], brass), column([4.6, 12, 4.6], [0, 10.4, 0], frame),
    column([6.1, 1.3, 6.1], [0, 15.9, 0], brass), block([15, 2.1, 5.8], [0, 17, 0], shade),
    block([28, 20, 5.8], [0, 27.5, 0], frame), block([25.7, 17.4, .82], [0, 27.5, 3.05], brass),
    block([24.5, 16.2, .72], [0, 27.5, 3.54], shade),
    block([28.7, 1.55, 6.5], [0, 37.9, 0], brass), block([24, 1.5, 5.4], [0, 39.2, 0], frame),
    ellipsoid([9.6, 9.6, 1.05], [-1, 28.4, 4.16], mint, "glow"),
  ];
  for (const s of [-1, 1]) {
    parts.push(block([.82, 14.1, 1.1], [s * 13.45, 27.5, 2.92], mint, "glow"));
    for (const x of [-9, 9]) parts.push(column([1, .65, 1], [x, 3.98, s * 3.2], brass));
  }
  // A lit brass orbit crosses in front of the planet and passes behind its far hemisphere.
  const orbit = a => {
    const u = 9.65 * Math.cos(a), v = 2.7 * Math.sin(a), tilt = .31;
    return [-1 + u * Math.cos(tilt) - v * Math.sin(tilt), 28.4 + u * Math.sin(tilt) + v * Math.cos(tilt), 4.46 - .61 * Math.sin(a)];
  };
  for (let i = 0; i < 20; i++) parts.push(link("box", orbit(i * Math.PI / 10), orbit((i + 1) * Math.PI / 10), .78, .49, amber, "glow"));
  parts.push(ellipsoid([1.4, 1.4, .42], [7.8, 32.7, 4.15], amber, "glow"),
    block([10, .55, .4], [-4, 21, 4], mint, "glow"), block([3.7, .55, .4], [4.5, 21, 4], amber, "glow"));
  return { parts };
}

function heronStatue() {
  const slate = "#625e55", stone = "#b9ad93", bronze = "#658f86", dark = "#486f6a", tip = "#b99b62";
  const parts = [
    block([23, 2.1, 25], [0, 1.05, 0], slate), block([20.8, 3.4, 22.8], [0, 3.55, 0], stone),
    block([18.7, 1.2, 20.5], [0, 5.85, 0], "#c8bea4"), block([7.8, 1.8, .4], [0, 3.6, 11.52], tip),
    link("cyl", [-1.7, 6.2, 2.7], [-2.3, 13.5, -.1], 1.05, 1.05, tip),
    link("cyl", [-2.3, 13.4, -.1], [-2.2, 23.3, 1], 1.32, 1.32, dark),
    link("cyl", [2.2, 6.2, -2.1], [2.8, 13.5, -4.6], 1.05, 1.05, tip),
    link("cyl", [2.8, 13.4, -4.6], [2.1, 23.7, -1.6], 1.40, 1.40, dark),
    ellipsoid([11, 11.9, 19], [0, 25.7, -1.1], bronze, "toon", [.25, 0, 0]),
    link("cone", [0, 26, -7.5], [0, 25.7, -16], 7.1, 5.2, dark),
    link("cyl", [0, 25.1, 4.6], [0, 29.4, 8.85], 4.8, 4.45, bronze),
    ellipsoid([4.7, 5.2, 4.65], [0, 29.8, 8.6], bronze),
    link("cyl", [0, 30, 8.6], [0, 37, 6.85], 3.5, 3.5, bronze),
    ellipsoid([3.8, 4.3, 3.9], [0, 37.3, 7.12], bronze),
    link("cyl", [0, 37, 7], [0, 41.6, 10.7], 3.5, 3.5, bronze),
    ellipsoid([5.15, 5, 7.6], [0, 41.75, 11.1], "#80a191", "toon", [-.10, 0, 0]),
    link("cone", [0, 41.3, 14], [0, 40.5, 22.1], 1.72, 2.35, tip),
    link("cone", [0, 43.1, 9.9], [0, 43.5, 3.6], 2, 1.8, dark),
  ];
  for (const [ankleX, ankleZ] of [[-1.7, 2.7], [2.2, -2.1]]) {
    for (const toe of [-1, 0, 1]) {
      parts.push(link("cone", [ankleX, 6.65, ankleZ], [ankleX + toe * 1.6, 6.49, ankleZ + (toe ? 2.9 : 3.6)], .65, .52, tip));
    }
  }
  for (const s of [-1, 1]) {
    parts.push(ellipsoid([2.0, 8.5, 15], [s * 4.65, 25, -2.65], dark, "toon", [.22, 0, s * .09]));
    for (let i = 0; i < 3; i++) {
      parts.push(ellipsoid([.71, 1.5, 10 - i * .8], [s * (5.55 - i * .20), 24.7 + i * 1.45, -4 + i * .7], i === 1 ? "#85a494" : "#73998b", "toon", [.22, 0, 0]));
    }
    parts.push(ellipsoid([.69, 1.05, 1.15], [s * 2.38, 42.2, 12.35], "#e3bb71", "glow"));
  }
  return { parts };
}

function postHouse() {
  const plaster = "#e6cda8", wood = "#976e52", ivory = "#f3debd", roof = "#476a76", trim = "#314e57", coral = "#b65c49";
  const parts = [
    block([38, 2.5, 31], [0, 1.25, 0], "#918e7e"), block([34, 19, 26], [0, 12, 0], plaster),
    block([35, 1.25, 27], [0, 3, 0], wood),
  ];
  for (let i = 0; i < 7; i++) parts.push(block([33 - i * 4.58, 1.7, 26], [0, 22.15 + i * 1.61, 0], plaster));
  for (const s of [-1, 1]) {
    const roll = -s * .615;
    parts.push(block([24.1, 1.55, 31.4], [s * 9.73, 27.2, 0], roof, "toon", [0, 0, roll]),
      block([24.2, 1.02, 1.05], [s * 9.74, 26.7, 15.68], ivory, "toon", [0, 0, roll]));
    for (const z of [-9, -3.5, 2, 7.5, 13]) parts.push(block([24.2, .45, .58], [s * 9.83, 28.03, z], trim, "toon", [0, 0, roll]));
  }
  parts.push(block([2.6, 1.55, 32], [0, 34.06, 0], trim),
    block([4.6, 9.2, 4.3], [-9.4, 31.8, -6.8], "#aa7560"), block([5.65, 1.2, 5.5], [-9.4, 36.75, -6.8], ivory),
    block([4.2, .4, 4.15], [-9.4, 37.38, -6.8], trim), block([10.3, 15, .95], [6.9, 10.8, 13.2], wood),
    block([8.25, 13.8, .68], [6.9, 10.25, 13.95], coral), block([5.9, 4.9, .3], [6.9, 13, 14.36], "#b7d7d3", "glass"),
    block([3.5, .64, .45], [6.7, 8.9, 14.48], ivory), ellipsoid([.9, .9, .66], [9.63, 8.8, 14.5], "#e7b06a"),
    block([13, 1.5, 4.7], [6.9, 18.9, 14.53], trim, "toon", [.12, 0, 0]),
    block([12, 1.55, 5], [6.9, 1, 15.2], "#aaa493"), block([10.5, 1, 3.3], [6.9, 2.14, 14.7], "#c5bca4"),
    block([13.25, 10.8, .75], [-8.55, 12, 13.15], wood), block([11.4, 9, .45], [-8.55, 12, 13.67], "#96bec0", "glass"),
    block([.85, 9.65, .65], [-8.55, 12, 14.04], ivory), block([12, .76, .67], [-8.55, 12.15, 14.05], ivory),
    block([14.5, .97, 2.0], [-8.55, 6.9, 13.6], wood),
    block([.8, 9.2, 15], [17.17, 12.1, -1.6], wood), block([.42, 7.6, 13.6], [17.77, 12.1, -1.6], "#97bac2", "glass"),
    block([.65, 8.2, .8], [18.03, 12.1, -1.55], ivory), block([1.65, .88, 16.5], [17.5, 7.26, -1.6], wood),
    block([6.65, 3.85, .62], [0, 24.5, 13.42], trim),
    link("box", [-2.65, 25.6, 13.82], [0, 23.91, 13.82], .37, .35, ivory),
    link("box", [0, 23.91, 13.82], [2.65, 25.6, 13.82], .37, .35, ivory),
    block([1.8, .68, 2.7], [14.3, 15.4, 14], trim), ellipsoid([2.2, 3.1, 2.2], [14.3, 13.7, 15.1], "#ffd185", "glow"));
  return { parts };
}

async function readBlob(blob) {
  const url = URL.createObjectURL(blob);
  try { return await loadGlbAsset(url, { fetchImpl: fetch }); }
  finally { URL.revokeObjectURL(url); }
}

// Export a fluted ceramic vessel as a real binary glTF in memory. Its dense indexed
// surface exercises the normal importer and the renderer's face budget.
async function flutedVase() {
  const profile = [];
  for (let i = 0; i <= 320; i++) {
    const t = i / 320;
    const neck = (t - .80) / .12;
    const r = .83 + 1.35 * Math.sin(Math.PI * t) ** 1.3 - .55 * Math.exp(-neck * neck);
    profile.push(new Vector2(r, 6 * t));
  }
  const geometry = new LatheGeometry(profile, 192), pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), t = pos.getY(i) / 6;
    const flute = 1 + .055 * Math.cos(16 * Math.atan2(x, z) + t * 2.5) * Math.sin(Math.PI * t);
    pos.setXYZ(i, x * flute, pos.getY(i), z * flute);
  }
  geometry.computeVertexNormals();
  const material = new MeshStandardMaterial({ color: 0x4c91a1, roughness: .7 });
  try {
    const glb = await new GLTFExporter().parseAsync(new Mesh(geometry, material), { binary: true });
    return await readBlob(new Blob([glb], { type: "model/gltf-binary" }));
  } finally {
    geometry.dispose();
    material.dispose();
  }
}

const cases = [
  { id: "orbital-lightbox", name: "轨道灯箱", source: "积木 JSON · 霓虹灯牌", build: planetLightbox, view: [.38, .27, 1], night: true },
  { id: "bronze-heron", name: "苍鹭铜像", source: "积木 JSON · 青铜与石座", build: heronStatue, view: [1, .28, .49] },
  { id: "post-house", name: "海岬邮局", source: "积木 JSON · 建筑外观", build: postHouse, view: [.63, .40, 1] },
  { id: "whale-maid", name: "鲸鱼女仆", source: "GLB · 项目角色零件的原始坐标", load: () => loadGlbAsset("../packs/whale-maid/model.glb", { fetchImpl: fetch }), view: [.43, .28, 1] },
  {
    id: "damaged-glb", name: "截断的 GLB", source: "GLB · 不完整的二进制文件头",
    load: () => readBlob(new Blob([Uint8Array.of(0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 64, 0, 0, 0, 40)], { type: "model/gltf-binary" }))
  },
  { id: "budget-glb", name: "螺纹陶瓶", source: "GLB · 高面数旋转曲面", load: flutedVase, view: [.65, .42, 1] },
];

const qualityLabels = { full: "完整网格", simplified: "已简化", bounds: "包围盒", placeholder: "错误占位" };
const decimal = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });
const integer = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 });
function stagedAsset(studio, asset, view) {
  return studio.renderLayout([], view, (group, materials) => {
    const copies = [];
    let transparent;
    for (const kind of ["toon", "glass"]) {
      const original = asset[kind];
      if (!original) continue;
      const geo = original.clone().scale(.001, .001, .001);
      if (kind === "toon") geo.setAttribute("aLocal", geo.attributes.position);
      const isProxy = kind === "glass" && Number.isFinite(asset.placeholderOpacity);
      if (isProxy) transparent = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: asset.placeholderOpacity, depthWrite: false });
      const mesh = new Mesh(geo, isProxy ? transparent : materials[kind]);
      mesh.castShadow = mesh.receiveShadow = kind === "toon";
      group.add(mesh);
      copies.push(geo);
    }
    return () => {
      for (const geo of copies) geo.dispose();
      transparent?.dispose();
    };
  });
}

const el = (type, text) => {
  const item = document.createElement(type);
  if (text !== undefined) item.textContent = text;
  return item;
};
function card(sample, asset, src) {
  const article = el("article");
  article.dataset.id = sample.id;
  article.dataset.quality = asset.quality;
  article.dataset.ok = String(asset.ok);
  const stage = el("div");
  stage.className = "stage";
  const img = new Image();
  img.src = src;
  img.alt = sample.name;
  stage.append(img);
  const caption = el("div");
  caption.className = "caption";
  const title = el("div");
  title.className = "title";
  const h = el("h2"), link = el("a", sample.name);
  link.href = "?id=" + sample.id;
  h.append(link);
  const quality = el("span", qualityLabels[asset.quality] ?? asset.quality);
  quality.className = "quality";
  title.append(h, quality);
  const source = el("p", sample.source);
  source.className = "source";
  const fp = assetFootprint(asset), metrics = el("dl");
  for (const [label, value] of [
    ["三角面（源 → 绘制）", [asset.sourceTriangles, asset.triangles].map(n => Number.isFinite(n) ? integer.format(n) : "—").join(" → ")],
    ["宽 × 深 × 高", [fp.w, fp.d, fp.h].map(n => decimal.format(n)).join(" × ") + " mm"],
  ]) {
    const field = el("div");
    field.append(el("dt", label), el("dd", value));
    metrics.append(field);
  }
  caption.append(title, source, metrics);
  if (asset.error) {
    const err = el("p", String(asset.error));
    err.className = "error";
    caption.append(err);
  }
  article.append(stage, caption);
  return article;
}

const selected = new URLSearchParams(location.search).get("id");
const main = document.querySelector("main"), sheet = document.querySelector("#sheet"), notice = document.querySelector("#notice");
main.classList.toggle("single", Boolean(selected)); document.querySelector("#all").hidden = !selected;
const studios = new Map();
try {
  for (const sample of cases.filter(s => !selected || s.id === selected)) {
    const mode = sample.night ? "night" : "day";
    if (!studios.has(mode)) studios.set(mode, createModelStudio({ width: selected ? 1120 : 630, height: selected ? 660 : 334, night: !!sample.night }));
    const asset = sample.build ? blocksToGeometry(sample.build()) : await sample.load();
    sheet.append(card(sample, asset, stagedAsset(studios.get(mode), asset, sample.view)));
  }
  if (sheet.children.length) {
    await Promise.all([...sheet.querySelectorAll("img")].map(img => img.decode()));
    notice.hidden = true;
  } else notice.textContent = "图鉴里没有这个模型。";
  main.dataset.ready = "true";
} catch (error) {
  notice.textContent = String(error);
  throw error;
} finally { for (const studio of studios.values()) studio.dispose(); }

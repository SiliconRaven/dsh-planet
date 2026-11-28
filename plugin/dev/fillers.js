import { FILLER_NAMES } from "../src/client/planNames.js";
import { FILLERS } from "../src/scene/fillers.js";
import { HOUSE_STYLES, PALETTES } from "../src/shared/styles.js";
import { PAVINGS } from "../src/scene/geo.js";
import { mulberry32 } from "../src/scene/util.js";
import { createModelStudio } from "./model-studio.js";

// ?look=cyberpunk for a row, ?filler=foundry for one building, ?night=1 for the lit facade.

const query = new URLSearchParams(location.search);
const root = document.querySelector("main");
const night = query.get("night") === "1";
document.body.classList.toggle("night", night);
const street = query.get("street");
if (query.has("filler") || street) root.classList.add("single");
if (street) {
  root.classList.add("street");
  root.querySelector("h1").textContent = "临街模型陈列";
  root.querySelector("header span").textContent = "同一比例 · 街道在模型 +Z 侧";
}
const studio = createModelStudio({ night, width: street ? 1460 : query.has("filler") ? 1100 : 520, height: street ? 650 : query.has("filler") ? 730 : 360 });
function streetView(entries, look, ctx) {
  const width = entries.reduce((n, f) => n + f.w + 5, 0);
  let x = -width / 2;
  const placements = entries.map(f => {
    const lot = { build: f.build, ctx, x: x + f.w / 2, z: -f.d / 2 };
    x += f.w + 5;
    return lot;
  });
  const paving = PAVINGS[look];
  placements.push({ build(P) {
    P.box(width + 5, 1.7, 23, 0, -.9, 7.5, paving.a);
    for (const z of [-2, 17]) P.box(width + 5, .28, .7, 0, .12, z, paving.e ?? paving.b);
  } });
  return studio.renderLayout(placements, [.24, .45, 1]);
}
for (const [look, info] of Object.entries(HOUSE_STYLES)) {
  if (street && street !== look || query.has("look") && query.get("look") !== look) continue;
  const entries = (FILLERS[look] ?? []).filter(f => !query.has("filler") || query.get("filler") === f.id);
  if (!entries.length) continue;
  const row = document.createElement("section");
  row.id = look;
  if (entries.length > 5 && !street) row.classList.add("expanded");
  const title = document.createElement("h2");
  title.textContent = info.name;
  row.append(title);
  if (street) {
    const img = new Image();
    img.alt = info.name + "临街陈列";
    img.src = streetView(entries, look, { pal: PALETTES[look][0], level: 6, variant: 0, snow: false, rnd: mulberry32(1) });
    row.append(img); root.append(row); continue;
  }
  for (const [i, f] of entries.entries()) {
    const name = FILLER_NAMES[f.id] ?? f.id;
    const fig = document.createElement("figure");
    fig.dataset.id = f.id;
    const img = new Image();
    img.alt = info.name + " · " + name;
    img.src = studio.render(f.build, {pal: PALETTES[look][0], level: 6, variant: 0, snow: false, rnd: mulberry32(i+1)});
    const caption = document.createElement("figcaption"), label = document.createElement("b"), size = document.createElement("small");
    label.textContent = name;
    size.textContent = `Lv.${f.minLevel}　 ${f.w} × ${f.d} × ${f.h} mm`;
    caption.append(label,size); fig.append(img,caption); row.append(fig);
  }
  root.append(row);
}
await Promise.all(Array.from(root.querySelectorAll("img"), img => img.decode()));
studio.dispose();
root.dataset.ready = "true";

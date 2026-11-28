// The 12 level unlocks of one house style side by side, each with a little person for scale and the
// planner's footprint as a ring on the ground. ?look=mediterranean|steampunk|mushroom|…  ?pal=0..
// ?night=1 (lamps lit)  ?far=1 (the overview model)  ?kind=windmill (one, large)
// (one live canvas, a scissored viewport per kind: a headless browser hands back a stale picture
// from toDataURL of a WebGL canvas, so nothing here goes through data URLs)
import {
  Box3, Color, DirectionalLight, Group, Matrix4, Mesh, MeshBasicMaterial, OrthographicCamera,
  PCFSoftShadowMap, PlaneGeometry, RingGeometry, Scene, ShadowMaterial, SphereGeometry, Vector3, WebGLRenderer,
} from "three";
import { createLookUniforms } from "../src/scene/characters/materials.js";
import { MOVER_PARTS } from "../src/scene/extras.js";
import { mergeParts } from "../src/scene/geo.js";
import { INFRA, infraFor } from "../src/scene/infra.js";
import { makeKit } from "../src/scene/kit.js";
import { makeScale } from "../src/scene/scale.js";
import { glassMaterial, toonMaterial, worldUniforms } from "../src/scene/toon.js";
import { mulberry32 } from "../src/scene/util.js";
import { HOUSE_STYLES, PALETTES } from "../src/shared/styles.js";

const KINDS = [
  ["campfire", "篝火", 1, .022], ["well", "水井", 2, .014], ["pen", "畜栏", 2, .032], ["garden", "菜园", 3, null],
  ["lamp", "路灯", 3, .004], ["stall", "集市摊", 4, .017], ["fountain", "喷泉", 4, .021], ["windmill", "地标（风车位）", 3, .02],
  ["clockTower", "钟楼", 5, .02], ["tallTower", "高塔", 6, .025], ["crane", "港口吊机", 6, .011], ["lighthouse", "灯塔", 5, .016],
];
const q = new URLSearchParams(location.search);
const look = q.get("look") ?? "mediterranean", night = q.get("night") === "1", far = q.get("far") === "1";
const palI = Number(q.get("pal") ?? 0) % (PALETTES[look]?.length ?? 1);
const only = q.get("kind");
document.body.classList.toggle("night", night);

// the controls reload the page with their values
const sel = document.getElementById("look"), palSel = document.getElementById("pal");
for (const [id, info] of Object.entries(HOUSE_STYLES)) sel.add(new Option(`${info.name}${INFRA[id] ? "" : "（默认）"}`, id, false, id === look));
for (const [i, p] of (PALETTES[look] ?? []).entries()) palSel.add(new Option(p.name, i, false, i === palI));
document.getElementById("night").checked = night;
document.getElementById("far").checked = far;
const go = (k, v) => { q.set(k, v); location.search = q.toString(); };
sel.onchange = () => { q.delete("pal"); go("look", sel.value); };
palSel.onchange = () => go("pal", palSel.value);
document.getElementById("night").onchange = (e) => go("night", e.target.checked ? 1 : 0);
document.getElementById("far").onchange = (e) => go("far", e.target.checked ? 1 : 0);

const S = makeScale();
const kinds = KINDS.filter(([k]) => !only || only === k);
const cols = only ? 1 : 6, rows = Math.ceil(kinds.length / cols);
const CW = only ? 1100 : 420, CH = only ? 820 : 520, CAP = only ? 0 : 64;
const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(CW * cols, CH * rows, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFSoftShadowMap;
renderer.setScissorTest(true);
const sheet = document.getElementById("grid");
sheet.style.setProperty("--cols", cols);
sheet.style.setProperty("--ratio", `${CW} / ${CH}`);
sheet.prepend(renderer.domElement);

const scene = new Scene();
scene.background = new Color(night ? 0x30384c : 0xeae6dc);
const uniforms = worldUniforms(createLookUniforms());
uniforms.uHazeK.value = 0;
uniforms.uNightK.value = night ? 1 : 0;
if (night) uniforms.uLight.value.setRGB(.31, .36, .53);
const toon = toonMaterial(uniforms), glass = glassMaterial(uniforms);
glass.uniforms.uNight.value = uniforms.uNightK.value;
const sun = new DirectionalLight(0xffffff, 2);
sun.position.set(-.23, .41, .29);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -.2, right: .2, top: .24, bottom: -.2, near: .03, far: 1.5 });
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.bias = -.00018;
const ground = new Mesh(new PlaneGeometry(1, 1), new ShadowMaterial({ opacity: .17 }));
ground.rotation.x = -Math.PI / 2;
ground.position.y = -.00025;
ground.receiveShadow = true;
scene.add(sun, sun.target, ground);
const camera = new OrthographicCamera();

const palHex = { ...(PALETTES[look]?.[palI] ?? PALETTES.cottage[0]) };
const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

/** A stand-in person S.person tall (legs, body, head) in the maid's indigo. */
function person(kit) {
  const h = S.person;
  for (const s of [-1, 1]) kit.cyl(h * .045, h * .05, h * .42, { x: s * h * .06, y: h * .21 }, 0x3a3f66, 6);
  kit.cyl(h * .1, h * .15, h * .33, { y: h * .58 }, 0x4b5bb0, 8);
  kit.part(new SphereGeometry(h * .14, 10, 6).translate(0, h * .86, 0), 0xf3d6c4);
}

function build(kind) {
  const out = far ? { toon: [], glass: [] } : { toon: [], glass: [], hull: [] };
  const kit = makeKit(out);
  const fn = infraFor(look, kind);
  const p = { kind, x: 0, z: 0, yaw: 0, w: .056, d: .04 };
  const ctx = { rnd: mulberry32(7), pal: palHex, roofC: palHex.roof, accent: palHex.accent, low: far, seed: 7, p, reach: kind === "crane" ? .05 : 0 };
  const r = (fn ? fn(kit, S, ctx) : null) ?? {};
  kit.flush();
  let tris = 0;
  for (const g of [...out.toon, ...(out.hull ?? []), ...out.glass]) tris += tri(g);
  const box = new Box3();
  for (const g of [...out.toon, ...out.glass]) { g.computeBoundingBox(); box.union(g.boundingBox); }
  // the moving parts where the engine poses them (sails at the hub, gears), a person beside it
  const extra = makeKit(out);
  if (!far && r.hub) { MOVER_PARTS.sails(extra, S); extra.flush(r.hub[0], r.hub[1], r.hub[2], 0); }
  if (!far) for (const m of r.movers ?? []) { MOVER_PARTS[m.type](extra, S); extra.flush(m.x, m.y, m.z, m.yaw ?? 0); }
  person(extra);
  // (back right of the model: screen right is +x and -z from this camera, so it never hides the model)
  extra.flush(box.max.x + .009, 0, box.min.z + .004);
  return { out, tris, r, box };
}

function draw({ out }, kind, footprint, i) {
  const group = new Group();
  for (const [list, mat] of [[out.toon, toon], [out.glass, glass]]) {
    const geo = mergeParts(list);
    if (!geo) continue;
    if (mat === toon) geo.setAttribute("aLocal", geo.attributes.position);
    const mesh = new Mesh(geo, mat);
    mesh.castShadow = mesh.receiveShadow = mat === toon;
    group.add(mesh);
  }
  // the planner's footprint
  const ringMat = new MeshBasicMaterial({ color: 0xd0503a, transparent: true, opacity: .55 });
  if (footprint) {
    const ring = new Mesh(new RingGeometry(footprint - .0006, footprint, 48), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = .0002; group.add(ring);
  }
  scene.add(group);
  const center = new Box3().setFromObject(group).getCenter(new Vector3());
  camera.position.copy(center).add(new Vector3(.63, .52, 1).normalize().multiplyScalar(.7));
  camera.lookAt(center);
  camera.updateMatrixWorld();
  const ext = new Box3(), v = new Vector3(), m = new Matrix4();
  group.traverse((o) => {
    if (!o.isMesh) return;
    m.multiplyMatrices(camera.matrixWorldInverse, o.matrixWorld);
    const pos = o.geometry.attributes.position;
    for (let k = 0; k < pos.count; k++) ext.expandByPoint(v.fromBufferAttribute(pos, k).applyMatrix4(m));
  });
  const size = ext.getSize(new Vector3()), mid = ext.getCenter(new Vector3());
  const h = CH - CAP, halfH = Math.max(size.y, size.x * h / CW, .001) * .54, halfW = halfH * CW / h, k = CAP / h;
  Object.assign(camera, { left: mid.x - halfW, right: mid.x + halfW, top: mid.y + halfH, bottom: mid.y - halfH * (1 + 2 * k), near: .005, far: 2 });
  camera.updateProjectionMatrix();
  const col = i % cols, row = Math.floor(i / cols), y = (rows - 1 - row) * CH;
  renderer.setViewport(col * CW, y, CW, CH);
  renderer.setScissor(col * CW, y, CW, CH);
  renderer.render(scene, camera);
  scene.remove(group);
  group.traverse((o) => o.isMesh && o.geometry.dispose());
  ringMat.dispose();
}

for (const [i, [kind, name, level, footprint]] of kinds.entries()) {
  const cell = document.createElement("figure");
  cell.dataset.kind = kind;
  const own = INFRA[look] && Object.hasOwn(INFRA[look], kind);
  const none = own && INFRA[look][kind] === null;
  const cap = document.createElement("figcaption"), b = document.createElement("b"), small = document.createElement("small");
  b.textContent = `${name} · ${kind}`;
  if (none) small.textContent = `Lv.${level} · 本风格没有（不放置）`;
  else {
    const built = build(kind);
    draw(built, kind, footprint, i);
    // (one viewport per task: a software GPU drops the context on one long frame)
    await new Promise((res) => setTimeout(res, 40));
    const s = built.box.getSize(new Vector3()).multiplyScalar(1000);
    const r = built.r;
    small.textContent = `Lv.${level} · ${own ? "本风格" : "默认"} · ${far ? "远景" : "近景"} ${Math.round(built.tris)} 三角 · ${s.x.toFixed(0)}×${s.z.toFixed(0)}×${s.y.toFixed(0)} mm${r.light ? " · 灯" : ""}${r.movers ? ` · ${r.movers.length} 动件` : ""}${r.hub ? " · 风车叶" : ""}`;
  }
  cap.append(b, small);
  cell.append(cap);
  sheet.append(cell);
}
document.querySelector("main").dataset.ready = "true";

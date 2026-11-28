// Scene-only test page: the three.js chunk + the data model, no React UI.
//   ?preset=real|busy|backside|empty|huge|mass  ?hour=22  ?focus=<islandId>|attention  ?ff=<seconds>  ?lib=lib
//   ?pack=whale-maid&anims=maid  ?names=1 (resident names + M3a bubbles)  ?dist=0.5&pitch=0.6 (with focus)
//   ?level=1..6 (every island at that level)  ?terrain=plain|hills|cliffs|lake|archipelago (M3b dev overrides)
//   ?biome=  ?houseStyle=  ?extras=a,b  ?palette=0..  ?specialty=library:0.5,machine:0.3  (M3b-2 style overrides)
//   ?only=<islandId>,…  (the style / level / terrain overrides apply to these islands only)
//   ?sync=0 (build islands across frames as the app does)  ?quality=auto|0..6|full|no-bloom|dpr-1.5|dpr-1|lean|lite|low  ?house=<i> (with focus: in front of a home)
//   M3b §12: ?houseStyle=chinese|outpost  ?biome=jiangnan|highland  ?extras=pagoda,archBridge,redLanterns,pavilion,moonGate,conveyor,relayTower
//   ?levelup=1 (with focus: play the island's level-up a moment after opening)
//   ?bpfile=<url> (a saved version { blueprint, assets } on the ?only= or ?focus= island)
//   ?bp=<url-encoded JSON> (a blueprint, docs/blueprint-api.md, on every island or the ?only= ones); "demo" in place
//     of a model (landmark, replace.houses, replace.fillers[id]) is a little two-tone block house, e.g.
//     ?bp={"plan":{"kind":"grid","turn":30},"coast":"seawall","replace":{"houses":"demo"}}
import { buildWorld } from "../src/model/index.js";
import { DEFAULT_NAME_POOL } from "../src/shared/names.js";
import { makePreset } from "./presets.js";
import { continentWorld } from "../src/world/continentWorld.js";
import { bpStyle } from "../src/client/blueprintWorld.js";
import { defaultStyle } from "../src/shared/styles.js";

const q = new URLSearchParams(location.search);
/** ?bp=: the blueprint, "demo" models swapped in; null if it does not parse */
function devBlueprint(s) {
  const demo = () => ({ w: 40, d: 32, h: 46, build(P, { pal } = {}) {
    P.box(40, 26, 32, 0, 13, 0, pal?.wall ?? 0xe8d9b8);
    P.box(44, 4, 36, 0, 28, 0, 0xd9663a);
    P.box(22, 16, 18, -6, 38, -4, 0x3f7fd0);
    P.box(10, 16, 1, 6, 8, 16.5, 0x5a3b2a);
    P.glow(8, 6, 1, -10, 16, 16.5, 0xffd98a);
  } });
  try {
    const bp = JSON.parse(s);
    if (bp?.landmark === "demo") bp.landmark = demo();
    if (bp?.replace?.houses === "demo") bp.replace.houses = demo();
    for (const [id, m] of Object.entries(bp?.replace?.fillers ?? {})) if (m === "demo") bp.replace.fillers[id] = demo();
    return bp;
  } catch { return null; }
}
const factories = new Map();
window.__ModuleLoader__ = { load(def) { factories.set(def.chunk ?? def.id, def.factory); } };
await new Promise((res, rej) => {
  const s = document.createElement("script");
  s.src = `../${q.get("lib") === "lib" ? "lib" : "dist"}/client.three.js?rev=${Date.now()}`;
  s.onload = res; s.onerror = rej;
  document.head.appendChild(s);
});
const mod = factories.get("client.three.js")(() => { throw new Error("no require"); });
const p = makePreset(q.get("preset") ?? "busy", Date.now());
const status = new Map(Object.entries(p.status).map(([id, st]) => [id, st.pending ? { ...st, pendingInteraction: { ...st.pending, answer: async () => {} } } : st]));
// ?names=1: a default resident name for anyone the model has not named, and summary-like bubbles (some of
// them long, as agent-pulse summaries read, so the one-line / two-line cut shows) — M3a §4, §6.1
const NAMES = DEFAULT_NAME_POOL;
function withNames(w) {
  if (q.get("names") !== "1") return w;
  const people = w.people.map((x, i) => {
    const kind = { waiting: "ask", error: "error", done: "report", working: "work" }[x.state] ?? (x.activity === "doze" ? "sleep" : "idle");
    const long = i % 3 === 0 ? "，顺手把测试也补上了，跑了三遍都过" : "";
    const text = kind === "sleep" ? "z" : kind === "idle" ? (i % 3 ? null : "上一轮：把气泡做成了金边，还调了名字牌") : kind === "ask" ? `请示：${x.pending?.reason ?? x.line}` : `${x.line}${kind === "work" ? long : ""}`;
    const name = x.name || (x.sub ? `${NAMES[i % NAMES.length]}·学徒 1` : NAMES[i % NAMES.length]);
    const bubble = kind === "work" && x.bubble ? { ...x.bubble, text: `${x.bubble.text}${long}` } : x.bubble ?? { kind, text, sticky: kind === "ask" || kind === "error" || kind === "report" };
    return { ...x, name, bubble: kind === "idle" && !bubble.text ? null : bubble };
  });
  return { ...w, people };
}
// ?layout=continent&cap=4: continent mode (src/world/continentWorld.js), the same world on continents
const geo = (w) => (q.get("layout") === "continent" ? continentWorld(w, { cap: Number(q.get("cap") ?? 4) }).world : w);
// ?bpfile=<url>: a JSON { blueprint, assets: [{ id, name, type, url, at }] } (an island's saved version and the
// player's models it uses) on the ?only= islands, or the ?focus= one: to look at an AI's city beside the built-ins
const bpFile = q.has("bpfile") ? await (await fetch(q.get("bpfile"), { cache: "no-store" })).json() : null;
const bpOn = new Set(q.has("only") ? q.get("only").split(",") : [q.get("focus")]);
const withBp = (w) => (bpFile ? {
  ...w,
  assets: bpFile.assets,
  islands: w.islands.map((i) => (bpOn.has(i.id) ? {
    ...i,
    style: bpFile.blueprint?.style ? bpStyle(i.style ?? defaultStyle(i), bpFile.blueprint.style) : i.style,
    blueprint: { rev: 1, current: bpFile.blueprint },
  } : i)),
} : w);
const world = withBp(geo(withNames(buildWorld({ workspaces: p.workspaces, sessions: p.sessions, status, now: Date.now(), slotMemory: p.slotMemory ?? {} }))));
const selections = [];
const engine = mod.createPlanet({ onSelect: (s) => selections.push(s), onEvent: () => {} });
engine.attach(document.getElementById("stage"));
// ?pack=whale-maid&anims=maid: the M2 character pack and animation set
if (q.get("pack")) {
  const id = q.get("pack");
  const pack = await (await fetch(`../packs/${id}/pack.json`, { cache: "no-store" })).json();
  await engine.setCharacterPack({ ...pack, base: `../packs/${id}/` });
}
if (q.get("anims")) engine.setAnimationSet(await (await fetch(`../packs/${q.get("anims")}/anims.json`, { cache: "no-store" })).json());
if (["level", "terrain", "biome", "houseStyle", "extras", "palette", "specialty", "houses", "floors", "size", "bp"].some((k) => q.has(k))) {
  engine.setDevOverrides({
    bp: q.has("bp") ? devBlueprint(q.get("bp")) : null,
    // ?houses=n ?floors=n ?size=x: an island's homes, their storeys and its size (layout checks)
    houses: q.has("houses") ? Number(q.get("houses")) : null, floors: q.has("floors") ? Number(q.get("floors")) : null, size: q.has("size") ? Number(q.get("size")) : null,
    level: q.has("level") ? Number(q.get("level")) : null, terrain: q.get("terrain"), biome: q.get("biome"), houseStyle: q.get("houseStyle"),
    extras: q.has("extras") ? q.get("extras").split(",").filter(Boolean) : null, palette: q.has("palette") ? Number(q.get("palette")) : null,
    specialty: q.has("specialty") ? q.get("specialty").split(",").map((x) => { const [kind, share] = x.split(":"); return { kind, share: Number(share ?? 0.5) }; }) : null,
    only: q.has("only") ? q.get("only").split(",") : null,
  });
}
engine.setWorld(world);
// (islands are built across frames; the dev page finishes them at once unless ?sync=0)
if (q.get("sync") !== "0") engine.flushBuilds();
if (q.has("quality")) engine.setQuality(q.get("quality"));
if (q.has("hour")) engine.setHour(Number(q.get("hour")));
const focus = q.get("focus");
if (focus === "attention" && world.attention) engine.turnTo(world.attention.islandId, { ms: 1 });
else if (focus) {
  const o = { ms: 1 };
  for (const k of ["dist", "pitch", "yaw"]) if (q.has(k)) o[k] = Number(q.get(k));
  engine.focusIsland(focus, o);
}
if (q.has("job")) engine.devForceJob(q.get("job"));
if (q.has("look")) { const o = { ms: 1 }; for (const k of ["dist", "pitch", "turn"]) if (q.has(k)) o[k] = Number(q.get(k)); engine.focusThing(focus, q.get("look"), o); }
if (q.has("station")) { const o = { ms: 1 }; for (const k of ["dist", "pitch", "turn"]) if (q.has(k)) o[k] = Number(q.get(k)); engine.focusStation(focus, q.get("station"), o); }
if (q.has("house")) { const o = { ms: 1 }; for (const k of ["dist", "pitch"]) if (q.has(k)) o[k] = Number(q.get(k)); engine.focusHouse(focus, Number(q.get("house")), o); }
if (q.has("person")) engine.focusPerson(q.get("person") === "first" ? world.people[0]?.id : q.get("person"));
if (q.has("act")) {
  const who = world.people.find((x) => x.activity === q.get("act") && (!q.has("island") || x.islandId === q.get("island")));
  const po = {};
  if (q.has("pdist")) po.dist = Number(q.get("pdist"));
  if (q.has("ppitch")) po.pitch = Number(q.get("ppitch"));
  if (who) { engine.focusPerson(who.id, po); if (q.get("sel") !== "0") engine.setSelection({ kind: "person", id: who.id }); }
}
if (q.get("sel") === "island") { // select the focused island (or the first person's), as a click on it would
  const id = focus && focus !== "attention" ? focus : (world.people[0]?.islandId ?? world.attention?.islandId);
  if (id) engine.setSelection({ kind: "island", islandId: id });
}
if (q.has("ff")) engine.fastForward(Number(q.get("ff")));
if (q.has("fxslow")) engine.devLevelUpSlow(Number(q.get("fxslow")));
if (q.has("levelup") && focus) setTimeout(() => engine.devLevelUp(focus, q.has("to") ? Number(q.get("to")) : undefined), Number(q.get("levelup")) > 1 ? Number(q.get("levelup")) : 600);
// ?churn=1: flip random states every 1.5 s so people walk between spots (tests routes + invariants)
const walkLog = [];
if (q.get("churn") === "1") {
  const ids = p.sessions.ids;
  let k = 0;
  setInterval(() => {
    const id = ids[(k++ * 7919) % ids.length];
    const st = status.get(id) ?? {};
    if (st.pendingInteraction) return;
    p.sessions.byId[id] = { ...p.sessions.byId[id], updatedAt: Date.now() };
    status.set(id, st.running ? { running: false, completionUnread: true } : { running: true, completionUnread: false });
    const w = withBp(geo(withNames(buildWorld({ workspaces: p.workspaces, sessions: p.sessions, status, now: Date.now(), slotMemory: world.slotMemory }))));
    engine.setWorld(w);
    window.__scene.world = w;
  }, 1500);
  // sample walking problems
  setInterval(() => { const r = engine.checkInvariants(); for (const x of r.warn) if (!x.startsWith("object counts")) walkLog.push(x); for (const x of r.bad) walkLog.push("BAD " + x); }, 200);
}
window.__scene = { engine, world, selections, mod, walkLog };

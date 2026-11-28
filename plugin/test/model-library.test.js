// 自定义 → 模型: the model library's catalog, search, filters, sorting and groups (client/modelLibrary.js),
// the built-ins it lists against the scene's registries and the engine's picture specs (scene/thumbs.js),
// and the model calls of client/bpEdit.js (rename, tags, delete with 409 usedBy) against dev/fake-host.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CATS, DEFAULT_FILTER, HOME_KINDS, LOOKS, STATION_KINDS, STATION_NAMES, TAG_LEN, TAG_MAX, builtinCatalog, catalog, facets, filterModels,
  groupModels, looksApply, normTags, ownCatalog, placeText, sizeKey, sortModels, sourceOf, subText, tidyFilter, usesOf, whenText, withSizes,
} from "../src/client/modelLibrary.js";
import { FILLER_IDS, LEISURE_IDS } from "../src/scene/registryIds.js";
import { FILLERS } from "../src/scene/fillers.js";
import { LEISURE } from "../src/scene/leisure.js";
import { STATION_LOOKS } from "../src/scene/stationLooks.js";
import { HOUSE_STYLES as HOUSE_FNS } from "../src/scene/houses.js";
import { HOUSE_STYLES } from "../src/shared/styles.js";
import { modelSizes } from "../src/scene/thumbs.js";

const A = (n) => `asset-${String(n).padStart(8, "0")}-1111-2222-3333-444444444444`;
const assets = [
  { id: A(1), name: "紫色灯箱", type: "blocks", size: [12, 22, 9], triangles: 60, by: "user", at: 3000, ai: true, tags: ["灯", "赛博"], url: "/x/1" },
  { id: A(2), name: "霓虹塔", type: "blocks", size: [30, 110, 30], triangles: 400, by: "agent:s004", at: 1000, ai: true, tags: ["塔", "#赛博"], url: "/x/2" },
  // (bigger than every built-in: the medieval cathedral's spires stand 552 mm)
  { id: A(3), name: "Big Ship", type: "glb", size: [900, 240, 360], triangles: 9000, by: "user", at: 2000, ai: false, url: "/x/3" },
  { name: "没有 id" },
];

test("built-ins: every style's buildings, leisure places, stations and homes, each with a name and a spec the engine draws", () => {
  const all = builtinCatalog();
  const n = (o) => Object.values(o).reduce((s, l) => s + l.length, 0);
  const by = (cat) => all.filter((x) => x.cat === cat);
  assert.equal(by("filler").length, n(FILLER_IDS));
  assert.equal(by("leisure").length, n(LEISURE_IDS));
  assert.equal(by("station").length, STATION_KINDS.length * LOOKS.length);
  assert.equal(by("home").length, HOME_KINDS.length * LOOKS.length);
  assert.equal(new Set(all.map((x) => x.key)).size, all.length, "keys are unique");
  assert.equal(new Set(all.map((x) => x.thumbKey)).size, all.length, "picture keys are unique");
  for (const x of all) {
    assert.equal(x.source, "builtin");
    assert.ok(x.name && x.name !== x.id || x.cat === "station" || x.cat === "home", `${x.key} has a Chinese name`);
    assert.ok(Object.hasOwn(HOUSE_STYLES, x.look), x.key);
    assert.deepEqual({ kind: x.thumb.kind, id: x.thumb.id, look: x.thumb.look }, { kind: x.cat, id: x.id, look: x.look });
    if (x.cat === "filler") assert.ok(FILLERS[x.look].some((f) => f.id === x.id && typeof f.build === "function"), x.key);
    if (x.cat === "leisure") assert.ok(LEISURE[x.look].some((e) => e.id === x.id && typeof e.build === "function"), x.key);
    if (x.cat === "station") assert.equal(typeof STATION_LOOKS[x.look]?.[x.id], "function", x.key);
    if (x.cat === "home") assert.equal(typeof HOUSE_FNS[x.id === "tent" ? "tent" : x.look], "function", x.key);
  }
  // the stations the scene draws per style are the ones listed (and named)
  for (const look of LOOKS) assert.deepEqual(Object.keys(STATION_LOOKS[look]).sort(), [...STATION_KINDS].sort(), look);
  for (const k of STATION_KINDS) assert.ok(STATION_NAMES[k]);
  assert.strictEqual(builtinCatalog(), all, "built once");
});

test("the engine's sizes cover every built-in building and go onto them only", () => {
  const sizes = modelSizes();
  for (const ids of Object.values(FILLER_IDS)) for (const id of ids) assert.ok(Array.isArray(sizes[id]) && sizes[id].length === 3 && sizes[id].every((v) => v > 0), id);
  const items = withSizes(builtinCatalog(), sizes);
  assert.ok(items.filter((x) => x.cat === "filler").every((x) => x.size));
  assert.ok(items.filter((x) => x.cat !== "filler").every((x) => x.size === null));
  assert.deepEqual(items.find((x) => x.id === "clock-tower").size, [40, 105, 40]);
  assert.strictEqual(withSizes(items, null), items);
});

test("own models: who made them, tidy tags, a picture key that changes with the file", () => {
  const own = ownCatalog(assets);
  assert.equal(own.length, 3, "an asset without an id is left out");
  assert.deepEqual(own.map((x) => x.source), ["mine", "ai", "mine"]);
  assert.equal(sourceOf({ by: "agent:abc" }), "ai");
  assert.equal(sourceOf({}), "mine");
  assert.deepEqual(own[1].tags, ["塔", "赛博"], "a leading # goes");
  assert.equal(own[2].ai, false);
  assert.equal(own[2].type, "glb");
  assert.deepEqual(own[0].thumb, { kind: "asset", asset: { id: A(1), type: "blocks", url: "/x/1", at: 3000 } });
  assert.notEqual(ownCatalog([{ ...assets[0], at: 4000 }])[0].thumbKey, own[0].thumbKey);
  assert.equal(subText(own[1]), "AI 做的 · 积木");
  assert.equal(subText(builtinCatalog().find((x) => x.id === "torii")), "和风町屋");
  assert.equal(subText(builtinCatalog().find((x) => x.cat === "station" && x.look === "nordic" && x.id === "desk")), "北欧木屋");
});

test("normTags: trimmed, one space, no #, no repeats (any case), short, a few at most", () => {
  assert.deepEqual(normTags(["  灯  ", "#灯", "Lamp", "lamp", "a  b", "", 3, null]), ["灯", "Lamp", "a b"]);
  assert.equal(normTags(["x".repeat(40)])[0].length, TAG_LEN);
  assert.equal(normTags(Array.from({ length: 20 }, (_, i) => `t${i}`)).length, TAG_MAX);
  assert.deepEqual(normTags("灯"), []);
});

test("filters: source, category, tag, style, search (name, tag, style name, every word)", () => {
  const items = catalog(assets, modelSizes());
  const ids = (f) => filterModels(items, { ...DEFAULT_FILTER, ...f }).map((x) => x.id);
  assert.deepEqual(ids({ source: "mine" }), [A(1), A(3)]);
  assert.deepEqual(ids({ source: "ai" }), [A(2)]);
  assert.equal(ids({ source: "builtin" }).length, builtinCatalog().length);
  assert.ok(filterModels(items, { ...DEFAULT_FILTER, cat: "leisure" }).every((x) => x.cat === "leisure" && x.source === "builtin"));
  assert.deepEqual(ids({ cat: "tag:赛博" }).sort(), [A(1), A(2)].sort());
  assert.deepEqual(ids({ cat: "tag:塔" }), [A(2)]);
  const cyber = filterModels(items, { ...DEFAULT_FILTER, look: "cyberpunk" });
  assert.ok(cyber.length > 5 && cyber.every((x) => x.look === "cyberpunk"));
  assert.deepEqual(ids({ q: "霓虹" }).slice(0, 1), [A(2)], "by name");
  assert.ok(ids({ q: "霓虹" }).includes("neonStorefront"), "the built-in 霓虹面铺 too");
  assert.deepEqual(ids({ q: "灯", source: "mine" }), [A(1)], "by tag");
  assert.ok(filterModels(items, { ...DEFAULT_FILTER, q: "赛博朋克 工位" }).every((x) => x.look === "cyberpunk" && x.cat === "station"), "every word, by style and category name");
  assert.equal(filterModels(items, { ...DEFAULT_FILTER, q: "赛博朋克 工位" }).length, STATION_KINDS.length);
  assert.deepEqual(ids({ q: "big ship" }), [A(3)], "any case");
  assert.deepEqual(ids({ q: "没有这种东西" }), []);
});

test("sorting: newest own first then the built-ins in order; by name; biggest first, unknown last", () => {
  const items = catalog(assets, modelSizes());
  const news = sortModels(items, "new");
  assert.deepEqual(news.slice(0, 3).map((x) => x.id), [A(1), A(3), A(2)]);
  assert.deepEqual(news.slice(3).map((x) => x.key), builtinCatalog().map((x) => x.key));
  const names = sortModels(ownCatalog(assets), "name").map((x) => x.name);
  assert.ok(names.indexOf("霓虹塔") < names.indexOf("紫色灯箱"), "pinyin order: ni before zi");
  assert.equal(names.length, 3);
  const big = sortModels(items, "size");
  assert.equal(big[0].id, A(3));
  const known = big.filter((x) => sizeKey(x) >= 0);
  assert.ok(big.slice(0, known.length).every((x) => sizeKey(x) >= 0), "the unknown sizes go last");
  for (let i = 1; i < known.length; i++) assert.ok(sizeKey(known[i - 1]) >= sizeKey(known[i]));
  assert.equal(sortModels(items, "name").length, items.length);
});

test("groups: own models first, then the built-in categories in order, empty ones left out", () => {
  const items = catalog(assets);
  assert.deepEqual(groupModels(items).map((g) => g.id), ["own", ...CATS.map((c) => c.id)]);
  assert.deepEqual(groupModels(filterModels(items, { ...DEFAULT_FILTER, cat: "home" })).map((g) => g.id), ["home"]);
  assert.deepEqual(groupModels(filterModels(items, { ...DEFAULT_FILTER, source: "ai" })).map((g) => [g.id, g.items.length]), [["own", 1]]);
});

test("facets and a filter that no longer fits", () => {
  const fc = facets(catalog(assets));
  assert.equal(fc.source.mine, 2);
  assert.equal(fc.source.ai, 1);
  assert.equal(fc.source.builtin, builtinCatalog().length);
  assert.equal(fc.cat.station, STATION_KINDS.length * LOOKS.length);
  assert.deepEqual(fc.tags[0], { name: "赛博", n: 2 }, "the most used tag first");
  assert.equal(fc.look.cyberpunk, builtinCatalog().filter((x) => x.look === "cyberpunk").length);
  assert.equal(tidyFilter({ cat: "tag:不存在" }, fc).cat, "all");
  assert.equal(tidyFilter({ cat: "tag:塔" }, fc).cat, "tag:塔");
  assert.equal(tidyFilter({ cat: "tag:塔", source: "builtin" }, fc).source, "all");
  assert.equal(tidyFilter({ cat: "station", source: "mine" }, fc).source, "all");
  assert.deepEqual(tidyFilter({}, fc), { ...DEFAULT_FILTER });
  assert.equal(tidyFilter({ look: "wafu", source: "mine" }, fc).look, "all", "a style says nothing about own models");
  assert.equal(tidyFilter({ look: "wafu", cat: "tag:塔" }, fc).look, "all");
  assert.equal(tidyFilter({ look: "wafu", cat: "leisure" }, fc).look, "wafu");
  assert.equal(looksApply({ ...DEFAULT_FILTER }), true);
  assert.equal(looksApply({ ...DEFAULT_FILTER, source: "ai" }), false);
  assert.equal(looksApply({ ...DEFAULT_FILTER, cat: "tag:塔" }), false);
});

test("who uses a model: islands, the AI's drafts, presets, named for the panel", () => {
  const state = {
    blueprints: { "ws:a": { current: { v: 2, placements: [{ asset: A(1), x: 0, z: 0 }] } }, "ws:b": { current: { v: 2, replace: { houses: A(2) } } }, "ws:c": { current: null } },
    drafts: { "ws:b": { blueprint: { v: 2, landmark: A(1) } } },
    presets: [{ id: "preset-1", name: "霓虹港", blueprint: { v: 2, replace: { fillers: { torii: A(1) } } } }, { id: "preset-2", name: "空", blueprint: { v: 2 } }],
  };
  const islands = [{ id: "ws:a", title: "港口" }, { id: "ws:b", title: "山城" }];
  const uses = usesOf(A(1), state, islands);
  assert.deepEqual(uses, [
    { kind: "island", key: "ws:a", name: "港口" },
    { kind: "draft", key: "ws:b", name: "山城" },
    { kind: "preset", id: "preset-1", name: "霓虹港" },
  ]);
  assert.deepEqual(usesOf(A(2), state, islands).map((u) => u.kind), ["island"]);
  assert.deepEqual(usesOf(A(3), state, islands), []);
  assert.deepEqual(usesOf(A(1), null), []);
  assert.equal(uses.map((u) => placeText(u, islands)).join("、"), "岛「港口」、草稿「山城」、预设「霓虹港」");
  // the host's usedBy names an island by its key only: the panel shows its title
  assert.equal(placeText({ kind: "island", key: "ws:a", name: "ws:a" }, islands), "岛「港口」");
  assert.equal(placeText({ kind: "island", key: "ws:z", name: "远方的岛" }, islands), "岛「远方的岛」");
});

test("whenText", () => {
  const now = 1_800_000_000_000;
  assert.equal(whenText(now - 5000, now), "刚刚");
  assert.equal(whenText(now - 5 * 60_000, now), "5 分钟前");
  assert.equal(whenText(now - 3 * 3600_000, now), "3 小时前");
  assert.equal(whenText(now - 2 * 86400_000, now), "2 天前");
  assert.equal(whenText(0, now), "");
});

test("rename, tags and delete through bpEdit against the harness's host: 409 says who uses it, force deletes", async () => {
  globalThis.location ??= { href: "http://localhost/" };
  const { createFakeHost } = await import("../dev/fake-host.js");
  const { deleteAsset, editBlueprint, renameAsset, setAssetTags } = await import("../src/client/bpEdit.js");
  const host = createFakeHost();
  const realFetch = globalThis.fetch;
  globalThis.fetch = (url, init) => host.fetch(url, init);
  try {
    let pokes = 0;
    const rt = { blueprintPoke: () => { pokes++; }, emit() {}, log() {}, fail() {} };
    const list = async () => (await (await host.fetch("/api/dsh-planet/assets")).json()).assets;
    const [lamp, tower] = await list();
    assert.ok(Array.isArray(lamp.tags));
    assert.equal((await renameAsset(rt, lamp.id, "  紫色小灯箱 ")).asset.name, "紫色小灯箱");
    await assert.rejects(renameAsset(rt, lamp.id, "   "), /名字/);
    assert.deepEqual((await setAssetTags(rt, lamp.id, normTags(["灯", "#灯", "路边"]))).asset.tags, ["灯", "路边"]);
    assert.ok(pokes >= 2, "the library is read again after each change");
    // an island uses the tower: not deleted, and the answer says where
    editBlueprint(rt, "ws:a", () => ({ v: 2, placements: [{ asset: tower.id, x: 0, z: 0 }] }));
    await new Promise((r) => setTimeout(r, 700));
    const first = await deleteAsset(rt, tower.id);
    assert.equal(first.inUse, true);
    assert.deepEqual(first.usedBy, [{ kind: "island", key: "ws:a", name: "ws:a" }]);
    assert.ok((await list()).some((a) => a.id === tower.id));
    const forced = await deleteAsset(rt, tower.id, { force: true });
    assert.equal(forced.ok, true);
    assert.ok(!(await list()).some((a) => a.id === tower.id));
    assert.equal((await deleteAsset(rt, lamp.id)).ok, true, "a model nobody uses goes at once");
    await assert.rejects(deleteAsset(rt, lamp.id), /没有这个模型/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

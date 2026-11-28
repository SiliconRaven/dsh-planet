// The island growth info and the 改造 panel's pure helpers (src/client/islandUi.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld } from "../src/model/index.js";
import { makePreset } from "../dev/presets.js";
import { LEVELS, devPoints, levelOf } from "../src/shared/growth.js";
import { BIOMES, EXTRAS, HOUSE_STYLES, PRESETS, TERRAINS, defaultStyle, resolveStyle } from "../src/shared/styles.js";
import {
  BIOME_LOOK, DIMS, MAX_EXTRAS, STYLE_ICONS, housesInfo, levelText, levelUpText, levelUps, livelyOf, lookLabel,
  pointsFormula, pointsParts, presetOf, progressOf, toggleExtra, topSpecialties,
} from "../src/client/islandUi.js";

const NOW = Date.UTC(2026, 10, 24, 12);

function worldOf(name, islandStyles = {}) {
  const p = makePreset(name, NOW);
  const status = new Map(Object.entries(p.status).map(([id, st]) => [id, st.pending ? { ...st, pendingInteraction: { ...st.pending, answer: async () => {} } } : st]));
  return buildWorld({ workspaces: p.workspaces, sessions: p.sessions, status, now: NOW, slotMemory: p.slotMemory ?? {}, islandStyles });
}

const growthAt = (points) => {
  const lv = levelOf(points);
  return { points, level: lv.level, levelName: lv.name, next: lv.next, houses: [], specialty: [], lively: true };
};

test("level badge and progress text", () => {
  assert.equal(levelText(growthAt(620)), "Lv.4 小镇");
  const p = progressOf(growthAt(1380));
  assert.equal(p.text, "再 120 点升到 城镇");
  assert.equal(p.nextName, "城镇");
  assert.ok(Math.abs(p.pct - (1380 - 500) / 1000) < 1e-9);
  assert.equal(progressOf(growthAt(0)).text, "再 30 点升到 村落");
  assert.equal(progressOf(growthAt(0)).pct, 0);
  assert.equal(progressOf(growthAt(29)).text, "再 1 点升到 村落");
  const top = progressOf(growthAt(9000));
  assert.equal(top.top, true);
  assert.equal(top.pct, 1);
  assert.equal(top.text, "已经是最高等级");
  assert.equal(progressOf(null), null);
});

test("progress text on every island of a real world matches the levels", () => {
  const w = worldOf("busy");
  for (const i of w.islands) {
    const p = progressOf(i.growth);
    const lv = LEVELS.find((l) => l.level === i.growth.level);
    assert.equal(levelText(i.growth), `Lv.${lv.level} ${lv.name}`);
    if (p.top) assert.equal(i.growth.next, null);
    else {
      assert.equal(p.text, `再 ${i.growth.next} 点升到 ${LEVELS[lv.level].name}`);
      assert.ok(p.pct >= 0 && p.pct < 1);
    }
  }
});

test("points: the parts add up to the island's points", () => {
  const w = worldOf("busy");
  for (const i of w.islands) {
    const { parts, total } = pointsParts(i.growth.totals);
    assert.equal(total, i.growth.points, i.title);
    assert.equal(parts.reduce((s, x) => s + x.pts, 0), total, i.title);
  }
  assert.equal(pointsFormula({ tokens: 123456 }), "对话写了 12.3 万 token ÷ 2000 = 62 点");
  assert.equal(pointsFormula({ tokens: 123456 }, 4), "对话写了 12.3 万 token ÷ 2000 × 4 = 248 点");
  assert.equal(pointsParts({ tokens: 9000 }).total, devPoints({ tokens: 9000 }));
  const m = pointsParts({ tokens: 9000 }, 2);
  assert.equal(m.parts.reduce((s, x) => s + x.pts, 0), m.total);
  assert.equal(pointsParts(null).total, 0);
  assert.equal(pointsParts({ tokens: -3 }).total, 0);
});

test("houses, specialties, lively", () => {
  const g = { houses: [{ floors: 1 }, { floors: 3 }, { floors: 2 }], specialty: [{ kind: "workshop", share: 0.62 }, { kind: "library", share: 0.214 }, { kind: "radio", share: 0.166 }], lively: false };
  assert.deepEqual(housesInfo(g), { count: 3, tallest: 3 });
  assert.deepEqual(topSpecialties(g), [{ kind: "workshop", name: "工坊区", pct: 62 }, { kind: "library", name: "图书馆", pct: 21 }]);
  assert.deepEqual(topSpecialties({ specialty: [] }), []);
  assert.deepEqual(topSpecialties({ specialty: [{ kind: "nope", share: 1 }, { kind: "guild", share: 0.001 }] }), [{ kind: "guild", name: "公会大厅", pct: 1 }]);
  assert.equal(livelyOf(g).word, "冷清");
  assert.equal(livelyOf({ lively: true }).word, "热闹");
  assert.deepEqual(housesInfo(null), { count: 0, tallest: 0 });
});

test("presetOf: the applied preset, else an exact look-alike, else none", () => {
  const island = { id: "ws:w-blog" };
  for (const p of PRESETS) {
    const s = resolveStyle(island, { preset: p.id });
    assert.equal(presetOf(s), p.id);
    assert.equal(lookLabel(s), `预设：${p.name}`);
    // 点缀 or colours changed by hand: still that preset
    assert.equal(presetOf(resolveStyle(island, { preset: p.id, extras: ["balloon"] })), p.id);
    assert.equal(presetOf(resolveStyle(island, { preset: p.id, palette: 1 })), p.id);
  }
  // a different environment: no longer the preset
  const moved = resolveStyle(island, { preset: "sakura-town", biome: "snow" });
  assert.equal(presetOf(moved), null);
  assert.equal(lookLabel(moved), "自己搭配");
  // picked by hand dimension by dimension, exactly like a preset: it is that preset
  const snow = PRESETS.find((p) => p.id === "snow-town");
  const byHand = resolveStyle(island, { biome: snow.biome, houseStyle: snow.houseStyle, terrain: snow.terrain, extras: [...snow.extras].reverse() });
  assert.equal(presetOf(byHand), "snow-town");
  assert.equal(presetOf(null), null);
  // the default look of an island that is not like any preset
  const plain = { preset: null, biome: "oasis", houseStyle: "mediterranean", terrain: "cliffs", palette: 0, extras: ["campfire"], custom: false };
  assert.equal(presetOf(plain), null);
  assert.equal(lookLabel(plain), "默认样子");
});

test("toggleExtra: on, off, at most 6", () => {
  assert.deepEqual(toggleExtra([], "torii"), ["torii"]);
  assert.deepEqual(toggleExtra(["torii", "sakura"], "torii"), ["sakura"]);
  const six = Object.keys(EXTRAS).slice(0, MAX_EXTRAS);
  assert.equal(toggleExtra(six, "stoneLantern"), six, "a seventh is not added");
  assert.deepEqual(toggleExtra(six, six[0]), six.slice(1), "but one can be taken off");
  assert.deepEqual(toggleExtra(undefined, "torii"), ["torii"]);
});

test("level-ups: never on the first run, once per rise, remembered at the highest level", () => {
  const isl = (id, level, kind = "workspace") => ({ id, kind, title: id, growth: { level, levelName: LEVELS[level - 1].name } });
  // first run: remember, announce nothing
  const a = levelUps(null, [isl("a", 2), isl("b", 4)]);
  assert.deepEqual(a.ups, []);
  assert.deepEqual(a.next, { a: 2, b: 4 });
  assert.equal(a.changed, true);
  // nothing moved
  const same = levelUps(a.next, [isl("a", 2), isl("b", 4)]);
  assert.deepEqual(same.ups, []);
  assert.equal(same.changed, false);
  // a rises, b dips (projections still loading), c is new
  const b = levelUps(a.next, [isl("a", 3), isl("b", 2), isl("c", 5)]);
  assert.deepEqual(b.ups, [{ islandId: "a", title: "a", level: 3, levelName: "村庄", from: 2 }]);
  assert.deepEqual(b.next, { a: 3, b: 4, c: 5 });
  assert.equal(levelUpText(b.ups[0]), "a 升到了 村庄！");
  // b back to where it was: not a level-up
  const c = levelUps(b.next, [isl("a", 3), isl("b", 4), isl("c", 5)]);
  assert.deepEqual(c.ups, []);
  // b above its best: announced
  assert.deepEqual(levelUps(c.next, [isl("b", 5)]).ups.map((u) => u.islandId), ["b"]);
  // islands that are gone stay remembered
  assert.equal(levelUps(c.next, []).next.a, 3);
  // the raft never levels up; silent remembers without announcing
  assert.deepEqual(levelUps({ raft: 1 }, [isl("raft", 6, "raft")]).ups, []);
  const quiet = levelUps({ a: 1 }, [isl("a", 3)], { silent: true });
  assert.deepEqual(quiet.ups, []);
  assert.equal(quiet.next.a, 3);
  // junk in storage counts as nothing stored
  assert.deepEqual(levelUps([1, 2], [isl("a", 3)]).ups, []);
});

test("level-ups on a real world: lowering one stored level announces exactly that island", () => {
  const w = worldOf("busy");
  const base = levelUps(null, w.islands).next;
  assert.ok(!("raft" in base), "the raft is not tracked");
  const target = w.islands.find((i) => i.kind === "workspace" && i.growth.level > 1);
  const r = levelUps({ ...base, [target.id]: target.growth.level - 1 }, w.islands);
  assert.deepEqual(r.ups.map((u) => u.islandId), [target.id]);
  assert.equal(levelUpText(r.ups[0]), `${target.title} 升到了 ${target.growth.levelName}！`);
});

test("the panel has an icon for every option and a look for every environment", () => {
  for (const d of DIMS) for (const k of Object.keys(d.table)) assert.ok(STYLE_ICONS[d.key][k], `${d.key}.${k}`);
  for (const k of Object.keys(EXTRAS)) assert.ok(STYLE_ICONS.extras[k], `extras.${k}`);
  for (const k of Object.keys(BIOMES)) assert.ok(BIOME_LOOK[k], k);
  assert.deepEqual(DIMS.map((d) => d.table), [BIOMES, HOUSE_STYLES, TERRAINS]);
});

test("the world's island style is what the panel resolves from rt.islandStyles", () => {
  const styles = { "ws:w-blog": { preset: "fairy-garden" }, "ws:w-notes": { biome: "snow", extras: ["snowman"] } };
  const w = worldOf("busy", styles);
  for (const i of w.islands) {
    if (i.kind === "raft") { assert.equal(i.style, null); continue; }
    assert.deepEqual(i.style, resolveStyle(i, styles[i.id]), i.id);
  }
  const blog = w.islands.find((i) => i.id === "ws:w-blog");
  assert.equal(presetOf(blog.style), "fairy-garden");
  const notes = w.islands.find((i) => i.id === "ws:w-notes");
  assert.equal(notes.style.biome, "snow");
  assert.equal(notes.style.houseStyle, defaultStyle(notes).houseStyle);
});

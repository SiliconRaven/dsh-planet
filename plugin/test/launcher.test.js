// 总入口: DSH's own pages apart from other plugins', the planet left out, labels resolved.
import { test } from "node:test";
import assert from "node:assert/strict";
import { groupPages, watchPages } from "../src/client/launcher.js";

const Icon = () => null;
const entry = (id, label, order) => ({ component: Icon, options: { id, label, order } });

test("groups: DSH's own pages first, then other plugins', the planet itself left out", () => {
  const g = groupPages([
    entry("context-insight", () => "上下文洞察", 40), entry("dsh-planet", () => "星球", 30),
    entry("schedules", () => "自动化任务", 10), entry("plugins", "插件", 0), entry("mnemon", "记忆系统", 50),
    entry("plugins", "重复", 0), { options: {} }, null,
  ]);
  assert.deepEqual(g.own.map((p) => [p.id, p.label]), [["plugins", "插件"], ["schedules", "自动化任务"]]);
  assert.deepEqual(g.others.map((p) => [p.id, p.label]), [["context-insight", "上下文洞察"], ["mnemon", "记忆系统"]]);
  assert.equal(g.own[0].Icon, Icon);
});

test("labels: a throwing or empty label falls back to the id", () => {
  const g = groupPages([entry("x", () => { throw new Error("no locale"); }, 1), entry("y", "  ", 2)]);
  assert.deepEqual(g.others.map((p) => p.label), ["x", "y"]);
});

test("watch: follows the slot and the locale; an old DSH without the API gives empty groups", () => {
  let list = [entry("plugins", "插件", 0)];
  const subs = [];
  const ctx = { slots: { entriesOfSlot: () => list, subscribe: (_k, fn) => { subs.push(fn); return () => subs.splice(subs.indexOf(fn), 1); } }, locale: { subscribe: () => () => {} } };
  const seen = [];
  const off = watchPages(ctx, (g) => seen.push(g.own.length + g.others.length));
  list = [...list, entry("mnemon", "记忆系统", 50)];
  subs[0]();
  off();
  assert.deepEqual(seen, [1, 2]);
  assert.equal(subs.length, 0);
  const empty = [];
  watchPages({}, (g) => empty.push(g));
  assert.deepEqual(empty, [{ own: [], others: [] }]);
});

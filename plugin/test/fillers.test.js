import { test } from "node:test";
import assert from "node:assert/strict";
import { Box3 } from "three";
import { FILLERS, fillerFor } from "../src/scene/fillers.js";
import { MEDIEVAL_KIT } from "../src/scene/medieval-kit.js";
import { workHelpers } from "../src/scene/stations.js";
import { HOUSE_STYLES, PALETTES } from "../src/shared/styles.js";
import { mulberry32 } from "../src/scene/util.js";

test("civic lots cover every house style and their real geometry fits each reservation", () => {
  assert.deepEqual(Object.keys(FILLERS).sort(), Object.keys(HOUSE_STYLES).sort());
  const ids = new Set();
  for (const [look, entries] of Object.entries(FILLERS)) {
    const [min, max] = { cyberpunk: [9, 15], research: [7, 8], outpost: [18, 20], mediterranean: [6, 8], steampunk: [6, 14], mushroom: [5, 8], medieval: [12, 13] }[look] ?? [3, 5];
    assert(entries.length >= min && entries.length <= max, look);
    for (const f of entries) {
      assert(typeof f.id === "string" && f.id && !ids.has(f.id), f.id);
      ids.add(f.id);
      assert([f.w, f.d, f.h, f.weight].every(n => Number.isFinite(n) && n > 0), f.id);
      assert(Number.isInteger(f.minLevel) && f.minLevel >= 1 && f.minLevel <= 6, f.id);
      assert(Number.isFinite(f.minSize) && f.minSize >= 0, f.id);
      for (const variant of [0, 1]) {
        let tris = 0;
        const bounds = new Box3();
        const collect = geo => {
          geo.computeBoundingBox();
          bounds.union(geo.boundingBox);
          tris += (geo.index?.count ?? geo.attributes.position.count) / 3;
          geo.dispose();
        };
        const P = workHelpers(collect, collect, () => {}, 1);
        const pal = PALETTES[look][variant];
        f.build(P, { pal, rnd: mulberry32(42 + variant), snow: !!variant, level: variant ? 6 : f.minLevel, variant });
        const tower = f.h >= 65 && f.h > Math.max(f.w, f.d) * 1.2;
        // (a kit model carries its own budget: medieval-kit.js, outpost-kit.js, steam-kit.js)
        const cap = MEDIEVAL_KIT.find(k => k.id === f.id)?.tris ?? f.budget ?? f.maxTris ?? (tower ? 900 : 600);
        assert(tris >= 150 && tris <= cap, `${look}/${f.id}: ${tris} triangles`);
        const ext = [...bounds.min.toArray(), ...bounds.max.toArray()];
        assert(ext.every(Number.isFinite), f.id);
        assert(bounds.min.x >= -f.w/2 - .06 && bounds.max.x <= f.w/2 + .06, f.id + " width");
        assert(bounds.min.z >= -f.d/2 - .06 && bounds.max.z <= f.d/2 + .06, f.id + " depth");
        assert(bounds.min.y >= -.65 && bounds.min.y <= .12, f.id + " base");
        assert(Math.abs(bounds.max.y-f.h) <= Math.max(3,f.h*.1), f.id + " height");
      }
    }
  }
});

test("lot selection respects unlocks and samples each eligible entry in proportion to its weight", () => {
  const noRoll = () => assert.fail("empty pool consumed a layout draw");
  assert.equal(fillerFor("future-style", { level: 6, size: 2.8, rnd: noRoll }), null);
  assert.equal(fillerFor("constructor", { rnd: noRoll }), null);
  for (const [look, entries] of Object.entries(FILLERS)) {
    assert.equal(fillerFor(look, { level: 0, size: 2.8, rnd: noRoll }), null);
    for (const level of [1, 2, 4, 5, 6]) for (const size of [.85, 1.15, 2.8]) {
      const pool = entries.filter(f => !f.templateOnly && level >= f.minLevel && size >= f.minSize);
      if (!pool.length) { assert.equal(fillerFor(look, { level, size, rnd: noRoll }), null); continue; }
      const sum = pool.reduce((n,f) => n+f.weight, 0);
      let cumulative = 0;
      for (const f of pool) {
        const draw = (cumulative + f.weight/2)/sum;
        assert.equal(fillerFor(look, { level, size, rnd: () => draw }), f);
        cumulative += f.weight;
      }
      assert.equal(fillerFor(look, { level, size, rnd: () => 0 }), pool[0]);
    }
    const drawSequence = () => {
      const rnd = mulberry32(2026);
      return Array.from({length: 8}, () => fillerFor(look, { level: 6, size: 2.8, rnd }).id);
    };
    assert.deepEqual(drawSequence(), drawSequence());
  }
});

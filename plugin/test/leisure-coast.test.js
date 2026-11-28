import { test } from "node:test";
import assert from "node:assert/strict";
import { Box3, Quaternion, Scene, Vector3 } from "three";
import { HOUSE_STYLES, PALETTES } from "../src/shared/styles.js";
import { createCharacterLayer, CU, POSES, PROPS } from "../src/scene/characters/index.js";
import { COAST, COAST_OF_LOOK } from "../src/scene/coast.js";
import { LEISURE } from "../src/scene/leisure.js";
import { BODY_R } from "../src/scene/scale.js";
import { workHelpers } from "../src/scene/stations.js";
import { mulberry32 } from "../src/scene/util.js";

const MM = 0.001;
const CLEARANCE = BODY_R / MM;

function modelBounds(build, label, crest) {
  const bounds = new Box3();
  let touchesCrest = false;
  function collect(geo) {
    try {
      for (const attr of Object.values(geo.attributes)) {
        assert.ok(attr.array.every(Number.isFinite), `${label} has non-finite geometry`);
      }
      geo.computeBoundingBox();
      bounds.union(geo.boundingBox);
      if (crest !== undefined && !touchesCrest) {
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          if (Math.abs(pos.getY(i) - crest) < .06) {
            touchesCrest = true;
            break;
          }
        }
      }
    } finally {
      geo.dispose();
    }
  }
  build(workHelpers(collect, collect, () => {}, 1));
  assert.ok(!bounds.isEmpty(), `${label} emitted no geometry`);
  if (crest !== undefined) assert.ok(touchesCrest, `${label} misses the ${crest} mm shore crest`);
  return bounds;
}

function clearAt(x, z, blocks) {
  return blocks.every(([bx, bz, radius]) => Math.hypot(bx - x, bz - z) >= radius + CLEARANCE);
}

function hasApproach([x, z], blocks) {
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    const dx = Math.sin(angle), dz = Math.cos(angle);
    let distance = 0;
    while (distance <= 24 && clearAt(x + dx * distance, z + dz * distance, blocks)) distance++;
    if (distance > 24) return true;
  }
  return false;
}

test("every style has usable leisure facilities and a clear approach to each slot", () => {
  assert.deepEqual(Object.keys(LEISURE).sort(), Object.keys(HOUSE_STYLES).sort());
  const ids = new Set();
  for (const [look, entries] of Object.entries(LEISURE)) {
    assert.ok(entries.filter(e => !e.needs).length >= 2, `${look} has two land activities`);
    for (const entry of entries) {
      const label = `${look}/${entry.id}`;
      assert.ok(typeof entry.id === "string" && entry.id.trim() && !ids.has(entry.id), label);
      ids.add(entry.id);
      assert.ok(typeof entry.activity === "string" && entry.activity.trim(), label);
      assert.ok(POSES.includes(entry.pose), `${label} pose ${entry.pose}`);
      assert.ok(entry.prop === null || PROPS.includes(entry.prop), `${label} prop ${entry.prop}`);
      assert.equal(typeof entry.pair, "boolean", label);
      assert.equal(entry.slots.length, entry.pair ? 2 : 1, label);
      assert.ok(entry.blocks.length, label);
      for (const block of entry.blocks) {
        assert.ok(block.length === 3 && block.every(Number.isFinite) && block[2] > 0, `${label} block ${block}`);
      }
      for (const slot of entry.slots) {
        assert.ok(slot.length === 3 && slot.every(Number.isFinite), `${label} slot ${slot}`);
        assert.ok(hasApproach(slot, entry.blocks), `${label} has no unobstructed approach to ${slot}`);
      }
      const bounds = modelBounds((P) => entry.build(P, {
        pal: PALETTES[look][0], rnd: mulberry32(1234), variant: 0, snow: false, level: 4,
      }), label);
      const floor = entry.needs === "pond" ? -8.5 : -1;
      assert.ok(bounds.min.y >= floor && bounds.min.y <= .2 && bounds.max.y > .2, `${label} base at ${bounds.min.y} mm`);
    }
  }
});

test("go players and tavern drinkers face one another with room for both rendered bodies", () => {
  for (const [look, id, pose, prop, seated] of [
    ["chinese", "go-table", "chess", null, true],
    ["research", "chess-club", "chess", null, true],
    ["medieval", "tavern-toast-table", "drink", "cup", false],
  ]) {
    const entry = LEISURE[look].find((item) => item.id === id);
    assert.ok(entry?.pair, id);
    assert.deepEqual([entry.pose, entry.prop], [pose, prop], id);
    const [a, b] = entry.slots;
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const spacing = Math.hypot(dx, dz);
    assert.ok(spacing * MM >= 2 * BODY_R, `${id} slot spacing`);
    const along = (yaw) => (Math.sin(yaw) * dx + Math.cos(yaw) * dz) / spacing;
    assert.ok(along(a[2]) > .99 && along(b[2]) < -.99, `${id} facing`);

    const scene = new Scene();
    const frame = { position: new Vector3(0, 1, 0), quaternion: new Quaternion(), groundY: .045, waterY: 0 };
    const layer = createCharacterLayer({ scene, frameOf: () => frame });
    try {
      layer.setPeople(entry.slots.map(([x, z, facing], i) => ({
        id: `${id}:${i}`, islandId: "leisure", target: [x * MM, z * MM], facing,
        pose, prop, door: [0, 0], scale: 1, sub: false, tint: 0x4c9aff,
      })));
      for (const t of [0, 2.4, 5.1, 11.6]) {
        layer.update(t, 1 / 30);
        const [left, right] = layer.positions();
        for (const person of [left, right]) {
          assert.ok(person?.visible && !person.walking, id);
          assert.equal(person.pose, pose, id);
          assert.equal(person.prop ?? null, prop, id);
          assert.equal(person.seated, seated, id);
          assert.ok(clearAt(person.x / MM, person.z / MM, entry.blocks), `${id} rendered body center @ ${t}`);
        }
        const centerGap = Math.hypot(left.x - right.x, left.z - right.z);
        assert.ok(centerGap >= 2 * BODY_R && Math.abs(centerGap - spacing * MM) < 3 * CU, `${id} center spacing ${centerGap} @ ${t}`);
      }
    } finally {
      layer.dispose();
    }
  }
});

test("seven shore profiles match all style assignments and adapt to chord length and crest height", () => {
  assert.deepEqual(COAST_OF_LOOK, {
    cyberpunk: "seawall", research: "seawall", outpost: "seawall",
    chinese: "embankment", medieval: "embankment", wafu: "rocks",
    nordic: "pier", cottage: "beach", mediterranean: "beach", steampunk: "ironDock", mushroom: "moss",
  });
  assert.deepEqual(Object.keys(COAST_OF_LOOK).sort(), Object.keys(HOUSE_STYLES).sort());
  assert.deepEqual(Object.keys(COAST).sort(), [...new Set(Object.values(COAST_OF_LOOK))].sort());
  for (const [kind, coast] of Object.entries(COAST)) {
    const look = Object.keys(COAST_OF_LOOK).find((name) => COAST_OF_LOOK[name] === kind);
    for (const [length, top] of [[18, 7], [63, 19]]) {
      const label = `${kind} ${length}×${top}`;
      const bounds = modelBounds((P) => coast.segment(P, {
        look, top, biome: look === "chinese" ? "jiangnan" : "meadow", pal: PALETTES[look][0], variant: 0,
      }, length), label, top);
      assert.ok(Math.abs(bounds.min.x + length / 2) < .08 && Math.abs(bounds.max.x - length / 2) < .08, `${label} endpoints`);
      assert.ok(Math.abs(bounds.min.y) < .15 && bounds.max.y >= top - .06, `${label} waterline/land`);
    }
  }
});

test("joined natural shore chords share the whole cross-section from crest to waterline", () => {
  function cut(kind, angle, atEnd, turn) {
    const len = 50, half = len / 2, start = atEnd ? len : 0;
    const slope = Math.tan(turn / 2) * (atEnd ? -1 : 1);
    const result = new Set();
    const collect = g => {
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const xFromJoin = x + half - start;
        if (Math.abs(xFromJoin - slope*z) > 1e-4) continue;
        const wx = xFromJoin*Math.cos(angle) - z*Math.sin(angle);
        const wz = xFromJoin*Math.sin(angle) + z*Math.cos(angle);
        result.add([wx,y,wz].map(n => Math.round(n*1000)).join(","));
      }
      g.dispose();
    };
    const ctx = { top: 14, variant: atEnd ? 0 : 1, [atEnd ? "endTurn" : "startTurn"]: turn };
    COAST[kind].segment(workHelpers(collect, collect, () => {}, 1), ctx, len);
    return [...result].sort();
  }
  for (const kind of ["beach","rocks","moss"]) for (const turn of [-.62,.62]) {
    const left = cut(kind, -turn/2, true, turn), right = cut(kind, turn/2, false, turn);
    assert(left.length >= 6, kind + " must include the slope, not just the center line");
    assert.deepEqual(left,right,kind + " corner");
  }
});

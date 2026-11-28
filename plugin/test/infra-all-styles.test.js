// Every house style the player can pick has its own table of the twelve level unlocks (src/scene/infra.js),
// so a growing island never borrows the generic DEFAULT models of another look (decision 133). A style may
// say it has none of a kind (null); the plaza's fountain, the street lamps and the market stalls it must have.
import { test } from "node:test";
import assert from "node:assert/strict";
import { INFRA } from "../src/scene/infra.js";
import { HOUSE_STYLES } from "../src/shared/styles.js";

const KINDS = ["campfire", "well", "pen", "garden", "lamp", "stall", "fountain", "windmill", "clockTower", "tallTower", "crane", "lighthouse"];
const NEVER_NULL = ["fountain", "lamp", "stall"];

test("every house style defines all twelve level unlocks itself", () => {
  const looks = Object.keys(HOUSE_STYLES);
  assert.ok(looks.length >= 11, "the 11 styles");
  for (const look of looks) {
    const t = INFRA[look];
    assert.ok(t, `${look}: has an INFRA table`);
    for (const kind of KINDS) {
      assert.ok(Object.hasOwn(t, kind), `${look}.${kind}: defined (a builder or null), not left to DEFAULT`);
      assert.ok(t[kind] === null || typeof t[kind] === "function", `${look}.${kind}: a builder or null`);
    }
    for (const kind of NEVER_NULL) assert.equal(typeof t[kind], "function", `${look}.${kind}: never null`);
  }
});

test("a palette index past the style's last one wraps instead of falling back to the cottage colours", async () => {
  const { PALETTES, paletteOf } = await import("../src/shared/styles.js");
  const n = PALETTES.outpost.length;
  assert.equal(paletteOf({ houseStyle: "outpost", palette: n }), PALETTES.outpost[0]);
  assert.equal(paletteOf({ houseStyle: "outpost", palette: n + 1 }), PALETTES.outpost[1 % n]);
  assert.equal(paletteOf({ houseStyle: "outpost" }), PALETTES.outpost[0]);
  assert.equal(paletteOf({ houseStyle: "nope", palette: 2 }), PALETTES.cottage[0]);
});

test("every house style builds its own six specialty buildings (workLooks.js), none left to the generic works", async () => {
  const { WORK_KINDS, WORK_LOOKS, workFor } = await import("../src/scene/workLooks.js");
  const { WORKS } = await import("../src/scene/works.js");
  for (const look of Object.keys(HOUSE_STYLES)) {
    for (const kind of WORK_KINDS) {
      assert.equal(typeof WORK_LOOKS[look]?.[kind], "function", `${look}.${kind}: its own builder`);
      assert.notEqual(workFor(look, kind), WORKS[kind], `${look}.${kind}: not the generic one`);
    }
  }
});

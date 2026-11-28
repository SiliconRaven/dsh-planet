// The island batches (src/scene/batches.js): an island rebuilt again and again in place, also when it
// is the batch's only one (three r170's optimize() leaves its free marks behind when nothing is left).
import { test } from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry, MeshBasicMaterial, Scene } from "three";
import { createBatch } from "../src/scene/batches.js";

const box = (n) => new BoxGeometry(1, 1, 1, n, n, n);

test("batches: the only island rebuilt bigger and smaller, many times", () => {
  const b = createBatch(new Scene(), new MeshBasicMaterial(), { name: "solo" });
  for (const n of [20, 45, 12, 60, 30, 90, 15, 120, 40, 140, 25]) {
    assert.doesNotThrow(() => b.set("only", box(n)), `rebuild at ${n}`);
    assert.ok(b.mesh.unusedVertexCount >= 0 && b.mesh.unusedIndexCount >= 0);
    assert.equal(b.triangles(), box(n).index.count / 3);
  }
});

test("batches: several islands, one rebuilt; removing them all and starting again", () => {
  const b = createBatch(new Scene(), new MeshBasicMaterial(), { name: "many" });
  for (const [id, n] of [["a", 20], ["b", 30], ["c", 25]]) b.set(id, box(n));
  for (const n of [45, 22, 80, 35, 100]) b.set("a", box(n));
  for (const id of ["a", "b", "c"]) b.set(id, null);
  assert.equal(b.triangles(), 0);
  assert.doesNotThrow(() => b.set("d", box(70)));
  assert.ok(b.mesh.unusedVertexCount >= 0);
});

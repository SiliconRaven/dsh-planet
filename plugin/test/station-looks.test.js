import { test } from "node:test";
import assert from "node:assert/strict";
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { HOUSE_STYLES, PALETTES } from "../src/shared/styles.js";
import { STATION_LOOKS } from "../src/scene/stationLooks.js";
import { buildStation, STATION_ORDER } from "../src/scene/stations.js";
import { ST } from "../src/scene/characters/stationDims.js";
import { stationFx } from "../src/scene/jobs.js";

function model(look, kind) {
  const parts = [];
  const add = (geometry) => parts.push(geometry);
  buildStation(add, { kind, x: 0, yaw: 0, z: 0 }, 0, false, { look, pal: PALETTES[look]?.[0], glass: add });
  return parts;
}
const triangles = (parts) => parts.reduce((n, g) => n + (g.index?.count ?? g.attributes.position.count) / 3, 0);

test("every house style builds seven stations inside the original set's triangle budget", () => {
  const counts = (look) => STATION_ORDER.map((kind) => {
    const parts = model(look, kind);
    const count = triangles(parts);
    for (const g of parts) g.dispose();
    return count;
  });
  const old = counts(undefined), sum = (list) => list.reduce((a, b) => a + b);
  assert.deepEqual(counts("future-look"), old);
  for (const look of Object.keys(HOUSE_STYLES)) {
    assert.deepEqual(Object.keys(STATION_LOOKS[look]).sort(), [...STATION_ORDER].sort());
    const actual = counts(look);
    assert(actual.every(n => n > 0));
    assert(sum(actual) <= sum(old), look);
    assert.equal(stationFx(look).screen, ["cyberpunk", "research", "outpost"].includes(look));
    assert.equal(stationFx(look).steam, look === "steampunk");
  }
});

test("typing, drawing and drafting hit the new geometry at the pose's contact surfaces", () => {
  const mat = new MeshBasicMaterial({ side: DoubleSide });
  for (const look of Object.keys(HOUSE_STYLES)) {
    for (const kind of ["desk", "whiteboard", "blueprint"]) {
      const parts = model(look, kind);
      const meshes = parts.map(g => new Mesh(g, mat));
      const board = kind === "whiteboard";
      const direction = new Vector3(0, board ? 0 : -1, board ? 1 : 0);
      const samples = board ? [-9, 0, 6] : kind === "desk" ? [-3, 3] : [-11, 11];
      for (const x of samples) {
        const origin = board ? [x, (ST.board.y0 + ST.board.y1) / 2, 4] :
          [x, 23, kind === "desk" ? ST.desk.keyZ : ST.blueprint.edgeZ + .5];
        const ray = new Raycaster(new Vector3(...origin).multiplyScalar(.001), direction);
        const hit = ray.intersectObjects(meshes, false)[0];
        assert.ok(hit, look + " " + kind + " missed");
        const contact = (board ? hit.point.z : hit.point.y) * 1000;
        const target = board ? ST.board.faceZ : kind === "desk" ? ST.desk.keyY : ST.blueprint.topY;
        assert(Math.abs(contact - target) <= .65, `${look} ${kind} at x=${x}: ${contact} vs ${target}`);
      }
      for (const g of parts) g.dispose();
    }
  }
  mat.dispose();
});

test("specialty buildings use the styled machine and scope; glass also renders for toon-only callers", () => {
  function parts(kind, look, withGlass) {
    const signatures = [];
    const emit = (g, colour) => {
      signatures.push([g.attributes.position.count, colour, g.attributes.position.getZ(0)]);
      g.dispose();
    };
    buildStation(emit, { kind, x: 0, z: 0, yaw: 0 }, 0, false, { look, glass: withGlass ? emit : undefined });
    return signatures;
  }
  for (const [look, kind, assembly] of [["cyberpunk", "machine", "engine"], ["medieval", "telescope", "observatory"]]) {
    const expected = parts(kind, look, true);
    const built = parts(assembly, look, true);
    assert(built.length > expected.length);
    assert.deepEqual(built.slice(0, expected.length), expected);
  }
  assert.deepEqual(parts("whiteboard", "research", false), parts("whiteboard", "research", true));
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { Box3, Raycaster, Vector3 } from "three";
import { STATION_IDS, VEHICLE_IDS } from "../src/scene/registryIds.js";
import { VEHICLES, TRANSIT_STATIONS, buildTrack, buildTransitStation, buildVehicle } from "../src/scene/vehicles.js";

function inspect(root) {
  const box = new Box3().setFromObject(root, true);
  const size = box.getSize(new Vector3()).multiplyScalar(1000).toArray();
  const moving = new Map();
  let tris = 0;
  root.traverse(node => {
    if (node.userData.axis) {
      assert.ok(!moving.has(node.name), node.name);
      assert.ok(node.children.length && ["x", "y", "z"].includes(node.userData.axis), node.name);
      moving.set(node.name, node.userData.axis);
    }
    if (!node.isMesh) return;
    const g = node.geometry;
    const pos = g.getAttribute("position"), normal = g.getAttribute("normal");
    assert.ok(pos.count && normal?.count === pos.count && g.getAttribute("color")?.count === pos.count, root.name);
    assert.ok(pos.array.every(Number.isFinite) && normal.array.every(Number.isFinite), root.name);
    tris += (g.index?.count ?? pos.count) / 3;
  });
  return { box, size, tris, moving };
}

test("transit models fit their stated sizes and budgets in both LODs and all looks", () => {
  for (const [ids, registry, build, nearBudget, lowBudget] of [
    [VEHICLE_IDS, VEHICLES, buildVehicle, 600, 240],
    [STATION_IDS, TRANSIT_STATIONS, buildTransitStation, 1500, 450],
  ]) {
    assert.deepEqual(Object.keys(registry).sort(), [...ids].sort());
    assert.equal(build("unknown"), null);
    for (const id of ids) {
      const def = registry[id], largest = [0, 0, 0];
      for (const look of ["modern", "cyberpunk", ...(id === "ferry" ? ["chinese", "jiangnan"] : [])]) {
        for (const roof of id === "helipad" ? [false, true] : [false]) {
          const near = inspect(build(id, { look, roof })), far = inspect(build(id, { look, roof, low: true }));
          assert.ok(near.tris > 0 && near.tris <= nearBudget, id + " near " + near.tris);
          assert.ok(far.tris > 0 && far.tris <= lowBudget && far.tris <= near.tris, id + " far " + far.tris);
          assert.deepEqual(far.moving, near.moving, id);
          for (const m of [near, far]) {
            assert.ok(Math.abs(m.box.min.y) < .001, id + " ground " + m.box.min.y);
            m.size.forEach((v, i) => {
              assert.ok(v > 0 && v <= def.size[i] + .15, id + " bound " + i + ": " + v + "/" + def.size[i]);
              largest[i] = Math.max(largest[i], v);
            });
          }
          if (def.seats) {
            assert.ok(def.seats.length, id);
            for (const seat of def.seats) {
              assert.equal(seat.length, 3);
              assert.ok(near.box.containsPoint(new Vector3(...seat).multiplyScalar(.001)), id + " seat");
            }
          }
        }
      }
      assert.ok(largest.every((v, i) => v >= def.size[i] * .85), id + " declared size");
    }
  }
});

test("wheel, rotor, propeller and windsock pivots can be driven by name in either LOD", () => {
  const axles = {
    taxi: ["frontAxle", "rearAxle"],
    motorcycle: ["frontWheel", "rearWheel"],
    lightRail: ["articulationAxle", "leadingAxle", "trailingAxle"],
    highSpeedRail: ["frontJointAxle", "leadingAxle", "rearJointAxle", "trailingAxle"],
  };
  for (const low of [false, true]) {
    for (const id of VEHICLE_IDS) {
      const model = buildVehicle(id, { low });
      const { moving } = inspect(model);
      if (id === "helicopter") {
        assert.equal(moving.get("spin"), "y");
        assert.equal(moving.get("tailRotor"), "x");
      } else if (id === "plane") {
        assert.equal(moving.get("propeller"), "z");
        for (const wheel of ["noseWheel", "wheelLeft", "wheelRight"]) assert.equal(moving.get(wheel), "x", wheel);
      } else if (Object.hasOwn(axles, id)) {
        assert.deepEqual([...moving.keys()].sort(), axles[id], id);
        assert.ok([...moving.values()].every(axis => axis === "x"), id);
      }
      for (const [name, axis] of moving) {
        const pivot = model.getObjectByName(name);
        const pos = pivot.position.clone();
        const child = pivot.children[0];
        const attr = child.geometry.attributes.position;
        const vertex = new Vector3();
        for (let i = 0; i < attr.count; i++) {
          vertex.fromBufferAttribute(attr, i);
          if (vertex.lengthSq() - vertex[axis] ** 2 > 1e-8) break;
        }
        const before = child.localToWorld(vertex.clone());
        pivot.rotation[axis] = Math.PI / 3;
        assert.deepEqual(pivot.position, pos);
        assert.ok(child.localToWorld(vertex.clone()).distanceTo(before) > 1e-7, id + "/" + name);
      }
    }
    assert.equal(inspect(buildTransitStation("airport", { low })).moving.get("windsock"), "y");
  }
});

test("waiting areas have headroom for a standing 36 mm person", () => {
  const waiting = [
    ["taxiStand", 3, 3.1, 8], ["motorcycleStop", 3, 3.1, 8], ["lightRailStation", 43, 58, -15],
    ["highSpeedRailStation", 43, 22, -15], ["pier", 4, 13, -8],
  ];
  for (const [id, x, y, z] of waiting) for (const low of [false, true]) {
    const model = buildTransitStation(id, { low });
    model.updateMatrixWorld(true);
    const origin = new Vector3(x, y + 1, z).multiplyScalar(.001);
    const ray = new Raycaster(origin, new Vector3(0, 1, 0));
    const roof = ray.intersectObject(model, true)[0];
    assert.ok(roof && roof.point.y * 1000 - y >= 38, id + " waiting area " + roof?.point.y * 1000);
  }
});

test("the neon variants include coloured lights and the covered sampan has its own hull and canopy", () => {
  for (const [ids, build] of [[VEHICLE_IDS, buildVehicle], [STATION_IDS, buildTransitStation]]) for (const id of ids) {
    const root = build(id, { look: "cyberpunk" });
    let glowing = false;
    root.traverse(n => { if (n.geometry?.attributes.aLit?.array.some(value => value >= 4)) glowing = true; });
    assert.ok(glowing, id);
  }
  const ferry = inspect(buildVehicle("ferry"));
  const waterTown = inspect(buildVehicle("ferry", { look: "chinese" }));
  assert.notEqual(ferry.tris, waterTown.tris);
  assert.deepEqual(waterTown.size, inspect(buildVehicle("ferry", { look: "jiangnan" })).size);
});

test("rail ports join at rail-head height, with matching gauge, on elevated and ground spans", () => {
  for (const low of [false, true]) for (const height of [4, 40]) {
    const opts = { low, height, piers: height > 4 };
    const first = buildTrack("straight", opts), bend = buildTrack("curve", opts), last = buildTrack("straight", opts);
    for (const model of [first, bend, last]) {
      const ports = model.userData.ports;
      assert.equal(ports.length, 2);
      for (const port of ports) for (const offset of [-.015, .015]) {
        const edge = new Vector3(...port.position).add(new Vector3(Math.cos(port.yaw) * offset, 0, -Math.sin(port.yaw) * offset));
        let vertices = 0;
        model.traverse(n => {
          const attr = n.geometry?.attributes?.position;
          if (!attr) return;
          for (let i = 0; i < attr.count; i++) if (new Vector3().fromBufferAttribute(attr, i).distanceTo(edge) <= .00092) vertices++;
        });
        assert.ok(vertices >= 2, "each rail head reaches its port");
        assert.equal(port.position[1], height / 1000);
      }
      const m = inspect(model);
      assert.ok(m.tris <= (low ? 450 : 1000));
      assert.ok(Math.abs(m.box.max.y - height / 1000) < 1e-6);
    }
    let tip = new Vector3(...first.userData.ports[1].position);
    for (const [model, yaw] of [[bend, 0], [last, Math.PI / 2]]) {
      const [start, end] = model.userData.ports;
      model.rotation.y = yaw;
      const inlet = model.localToWorld(new Vector3(...start.position));
      model.position.copy(tip).sub(inlet);
      assert.ok(model.localToWorld(new Vector3(...start.position)).distanceTo(tip) < 1e-6);
      tip = model.localToWorld(new Vector3(...end.position));
    }
    assert.ok(tip.distanceTo(new Vector3(.278, height / 1000, .214)) < 1e-6);
  }
});

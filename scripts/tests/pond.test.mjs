import assert from "node:assert/strict";
import { test } from "node:test";
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { loadSource } from "./helpers/load-source.mjs";

const { COLLISION_PONDS, PONDS, FLOWERS } = loadSource("src/constants/world/index.ts");
const { insidePond } = loadSource("src/constants/world/pond.ts");
const { pondBasin, pondPlants, pondRipples, POND_WATER_Y } = loadSource("src/components/world/environment/pondGeometry.ts");
const { checkCollision } = loadSource("src/utils/collision.ts");
const { findPath } = loadSource("src/utils/pathfinder.ts");

test("the visible water stops at the navigation and map boundary, including the inlet", () => {
  for (const [i, footprint] of COLLISION_PONDS.entries()) {
    const placement = PONDS[i];
    const water = new Mesh(pondBasin(true), new MeshBasicMaterial());
    water.position.set(placement.x, 0, placement.z);
    water.scale.setScalar(placement.scale);
    water.updateMatrixWorld();
    const ray = new Raycaster(), down = new Vector3(0, -1, 0);
    footprint.corners.forEach((a, j, points) => {
      const b = points[(j + 1) % points.length];
      const nx = a.z - b.z, nz = b.x - a.x, length = Math.hypot(nx, nz);
      for (const offset of [-0.024, 0.024]) {
        const x = (a.x + b.x) / 2 + offset * nx / length;
        const z = (a.z + b.z) / 2 + offset * nz / length;
        ray.set(new Vector3(x, 2, z), down);
        const wet = ray.intersectObject(water).length > 0;
        assert.equal(wet, offset > 0);
        // At jump height the two bordering village boulders no longer mask the bank.
        assert.equal(checkCollision(x, z, 2), wet);
      }
    });
    for (const { pos: [x, , z] } of FLOWERS) assert.equal(insidePond(footprint, x, z, 0.15), false);
    water.geometry.dispose();
    water.material.dispose();
  }
});

test("water lilies and localized ripples stay on the water and the bank can be reached on foot", () => {
  const pond = PONDS[0], footprint = COLLISION_PONDS[0];
  for (const geometry of [pondPlants(), pondRipples()]) {
    const vertices = geometry.getAttribute("position");
    for (let i = 0; i < vertices.count; i++) {
      const x = pond.x + pond.scale * vertices.getX(i), z = pond.z + pond.scale * vertices.getZ(i);
      assert.ok(insidePond(footprint, x, z));
      assert.ok(vertices.getY(i) >= POND_WATER_Y);
    }
    geometry.dispose();
  }
  let start = { x: 0, z: 0 };
  for (const end of [{ x: 7.15, z: 9.7 }, { x: 12.45, z: 6.7 }, { x: 8.15, z: 1.65 }]) {
    const path = findPath(start, end, checkCollision);
    assert.ok(path.length);
    for (const point of path) {
      const n = Math.max(1, Math.ceil(Math.hypot(point.x - start.x, point.z - start.z) / 0.04));
      for (let i = 0; i <= n; i++) {
        assert.equal(checkCollision(start.x + (point.x - start.x) * i / n, start.z + (point.z - start.z) * i / n), false);
      }
      start = point;
    }
    assert.ok(Math.hypot(start.x - end.x, start.z - end.z) < 1e-6);
  }
});

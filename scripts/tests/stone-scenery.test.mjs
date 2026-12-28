import assert from "node:assert/strict";
import { test } from "node:test";
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { loadSource } from "./helpers/load-source.mjs";

const world = loadSource("src/constants/world/index.ts");
const { RIVER_SURFACE_Y } = loadSource("src/constants/world/riverbanks.ts");
const { STONE_BEACH } = loadSource("src/constants/world/riverWalk.ts");
const { TRAIL_STONES, ROCK_RECORDS } = loadSource("src/components/world/environment/placements.ts");
const { createTrailStoneGeometry, createBoulderGeometry, createShorePebbleGeometry } =
  loadSource("src/components/world/environment/stoneGeometry.ts");
const { RIVER_BED_Y, buildRiverRibbon, riverbankProps } = loadSource("src/components/world/environment/riverGeometry.ts");

test("each authored step and obstacle retains a grounded, upward-facing stone", () => {
  const steps = world.STONE_PATHS.reduce((total, { start, end, density = 1.5 }) =>
    total + Math.floor(Math.hypot(end[0] - start[0], end[1] - start[1]) * density), 0);
  assert.equal(TRAIL_STONES.flat().length, steps);
  assert.equal(ROCK_RECORDS.flat().length, world.ROCKS.length);
  const ray = new Raycaster(), material = new MeshBasicMaterial();
  for (const [groups, geometryFor] of [[TRAIL_STONES, createTrailStoneGeometry], [ROCK_RECORDS, createBoulderGeometry]]) {
    groups.forEach((group, variant) => {
      const mesh = new Mesh(geometryFor(variant), material);
      mesh.matrixAutoUpdate = false;
      mesh.geometry.computeBoundingBox();
      for (const record of group) {
        mesh.matrix.copy(record.matrix);
        mesh.updateMatrixWorld(true);
        const ground = world.walkSurfaceHeight(record.x, record.z);
        ray.set(new Vector3(record.x, ground + 3, record.z), new Vector3(0, -1, 0));
        const surface = ray.intersectObject(mesh)[0];
        assert.ok(surface && surface.point.y > ground);
        assert.ok(mesh.geometry.boundingBox.clone().applyMatrix4(record.matrix).min.y < ground - 0.01);
      }
      mesh.geometry.dispose();
    });
  }
  material.dispose();
});

test("cobbles sit on the rendered gravel and the dry souvenir seam occurs at the real find", () => {
  const ray = new Raycaster(), point = new Vector3(), down = new Vector3(0, -1, 0);
  const plain = createShorePebbleGeometry(), quartz = createShorePebbleGeometry(true);
  const material = new MeshBasicMaterial();
  let striped = 0, fullySubmerged = 0, exposedCaps = 0;
  for (const river of world.RIVERS) {
    const bed = new Mesh(buildRiverRibbon(river, true), material);
    bed.position.y = RIVER_BED_Y;
    bed.updateMatrixWorld();
    const { stones, wetStones, stripedStones } = riverbankProps(river, bed.geometry);
    for (const group of [stones, wetStones, stripedStones]) {
      const positions = (group === stripedStones ? quartz : plain).attributes.position;
      for (const record of group) {
        let top = -Infinity, foot = Infinity;
        for (let i = 0; i < positions.count; i++) {
          const y = point.fromBufferAttribute(positions, i).applyMatrix4(record.matrix).y;
          top = Math.max(top, y);
          foot = Math.min(foot, y);
        }
        ray.set(point.set(record.x, 1, record.z), down);
        const ground = ray.intersectObject(bed)[0]?.point.y ?? -0.01;
        assert.ok(foot <= ground + 0.001 && top > ground, "cobble must touch its bed and break its surface");
        if (group === wetStones) {
          assert.ok(world.isRiverWater(record.x, record.z));
          if (top < RIVER_SURFACE_Y) fullySubmerged++;
          if (foot < RIVER_SURFACE_Y && top > RIVER_SURFACE_Y) exposedCaps++;
        }
        if (group === stripedStones) {
          assert.ok(Math.hypot(record.x - STONE_BEACH.x, record.z - STONE_BEACH.z) < 3);
          assert.equal(world.isRiverWater(record.x, record.z), false);
          striped++;
        }
      }
    }
    bed.geometry.dispose();
  }
  assert.ok(striped > 0 && fullySubmerged > 0 && exposedCaps > 0);
  plain.dispose();
  quartz.dispose();
  material.dispose();
});

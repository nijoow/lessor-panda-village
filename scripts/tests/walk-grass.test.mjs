import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSource } from "./helpers/load-source.mjs";

const { GROUND_COVER_RECORDS } = loadSource("src/components/world/environment/grassPlacements.ts");
const { createGroundCoverGeometry } = loadSource("src/components/world/environment/grassGeometry.ts");
const { openForGrass, trailEdgeDistance } = loadSource("src/constants/world/groundCover.ts");
const { STONE_BEACH, LEAF_CLEARING, RIVER_GATE } = loadSource("src/constants/world/riverWalk.ts");
const { BENCHES, isRiverWater } = loadSource("src/constants/world/index.ts");

test("the meadow fan, downstream sedge, understory and fallen leaves have different silhouettes", () => {
  const geometry = Object.fromEntries(Object.keys(GROUND_COVER_RECORDS).map(kind => [kind, createGroundCoverGeometry(kind)]));
  for (const g of Object.values(geometry)) {
    g.computeBoundingBox();
    const colors = g.attributes.color;
    assert.ok(colors.getY(0) < colors.getY(5));
    assert.ok(colors.getX(0) < colors.getX(5));
  }
  assert.ok(geometry.sedge.boundingBox.max.y > 2.5 * geometry.meadow.boundingBox.max.y);
  assert.ok(geometry.litter.boundingBox.max.y < 0.05);
  assert.ok(geometry.understory.boundingBox.max.x - geometry.understory.boundingBox.min.x > 0.8);
  for (const g of Object.values(geometry)) g.dispose();
});

test("grass clumps leave the collector's feet, benches, water and the path centre clear", () => {
  let triangles = 0;
  for (const [kind, instances] of Object.entries(GROUND_COVER_RECORDS)) {
    assert.ok(instances.length >= 40);
    for (const { x, z } of instances) {
      assert.equal(isRiverWater(x, z), false);
      assert.ok(trailEdgeDistance(x, z) >= 0.33);
      assert.ok([RIVER_GATE, LEAF_CLEARING, STONE_BEACH].every(p => Math.hypot(x - p.x, z - p.z) >= 1.65));
      assert.ok(BENCHES.every(p => Math.hypot(x - p.x, z - p.z) >= 2.3));
      assert.equal(openForGrass(x, z), true);
    }
    const g = createGroundCoverGeometry(kind);
    triangles += instances.length * g.index.count / 3;
    g.dispose();
  }
  // The previous single 24-face tuft submitted 795 placements.
  assert.ok(triangles < 795 * 24);
});

test("wildflower roots stay on the verge and fence rails share their end posts", () => {
  const { FLOWERS } = loadSource("src/constants/world/index.ts");
  const { checkCollision } = loadSource("src/utils/collision.ts");
  const { FLOWER_RECORDS, FENCE_POST_RECORDS, FENCE_RAIL_RECORDS } =
    loadSource("src/components/world/environment/placements.ts");
  const flowers = Object.values(FLOWER_RECORDS).flat();
  assert.equal(flowers.length, FLOWERS.length);
  for (const { x, z } of flowers) {
    assert.ok(trailEdgeDistance(x, z) > 0.24, `wildflower in path at ${x}, ${z}`);
    assert.equal(checkCollision(x, z), false, `wildflower inside a solid at ${x}, ${z}`);
  }
  const postKey = (x, z) => Math.round(x) + "," + Math.round(z);
  const posts = new Set(FENCE_POST_RECORDS.map(({ x, z }) => postKey(x, z)));
  assert.equal(posts.size, FENCE_POST_RECORDS.length);
  const joints = new Set();
  for (const { x, z, matrix } of FENCE_RAIL_RECORDS) {
    const [dx, , dz] = matrix.elements;
    for (const side of [-1, 1]) joints.add(postKey(x + side * dx, z + side * dz));
  }
  assert.deepEqual(posts, joints);
});

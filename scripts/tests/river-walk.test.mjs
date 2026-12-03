import assert from "node:assert/strict";
import { test } from "node:test";
import { Raycaster, Vector3, Mesh, MeshBasicMaterial } from "three";
import { loadSource } from "./helpers/load-source.mjs";

const world = loadSource("src/constants/world/index.ts");
const { RIVER_GATE, STONE_BEACH, LEAF_CLEARING } = loadSource("src/constants/world/riverWalk.ts");
const { riverSections } = loadSource("src/constants/world/riverbanks.ts");
const { buildRiverRibbon } = loadSource("src/components/world/environment/riverGeometry.ts");
const { buildBridgeGeometry } = loadSource("src/components/world/environment/bridgeGeometry.ts");
const { checkCollision } = loadSource("src/utils/collision.ts");
const { findPath } = loadSource("src/utils/pathfinder.ts");
const { PlayerController, EMPTY_PLAYER_KEYS } = loadSource("src/domain/player/controller.ts");
const { residentAt } = loadSource("src/domain/residents.ts");
const { RESIDENT_IDS, ROUTINE_SECONDS } = loadSource("src/constants/world/residents.ts");

test("the rendered ribbon faces the camera and ends at the real shoreline on every bend", () => {
  for (const river of world.RIVERS) {
    const sections = riverSections(river);
    const geometry = buildRiverRibbon(river, false);
    const positions = geometry.attributes.position;
    const perRow = positions.count / sections.length;
    const normals = geometry.attributes.normal;
    sections.forEach((section, i) => {
      for (const [index, bank] of [[i * perRow, section.left], [(i + 1) * perRow - 1, section.right]]) {
        assert.ok(Math.hypot(positions.getX(index) - bank.x, positions.getZ(index) - bank.z) < 1e-5);
        assert.ok(normals.getY(index) > 0.99);
        const dx = bank.x - section.x, dz = bank.z - section.z;
        assert.equal(world.isRiverWater(section.x + dx * 0.99, section.z + dz * 0.99), true);
        assert.equal(world.isRiverWater(section.x + dx * 1.01, section.z + dz * 1.01), false);
      }
    });
    geometry.dispose();
  }
});

test("characters track the physical deck height, with enough width for passing", () => {
  for (const bridge of world.BRIDGES) {
    const mesh = new Mesh(buildBridgeGeometry(bridge), new MeshBasicMaterial());
    mesh.position.set(bridge.x, 0, bridge.z);
    mesh.rotation.y = bridge.rotation;
    mesh.updateMatrixWorld();
    const ray = new Raycaster();
    for (const fraction of [-0.46, -0.32, -0.18, 0, 0.23, 0.41]) {
      for (const across of [-0.85, 0, 0.85]) {
        const along = bridge.length * fraction;
        const pos = mesh.localToWorld(new Vector3(along, 3, across));
        ray.set(pos, new Vector3(0, -1, 0));
        const surface = ray.intersectObject(mesh)[0];
        assert.ok(surface);
        assert.ok(Math.abs(world.walkSurfaceHeight(pos.x, pos.z) - surface.point.y) < 0.022);
        assert.equal(checkCollision(pos.x, pos.z), false);
      }
    }
    for (const side of [-1, 1]) {
      const rail = mesh.localToWorld(new Vector3(0, 0, side * (bridge.width / 2 - 0.06)));
      assert.equal(checkCollision(rail.x, rail.z), true);
      const river = mesh.localToWorld(new Vector3(0, 0, side * (bridge.width / 2 + 1.2)));
      assert.equal(checkCollision(river.x, river.z), true);
    }
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});

test("the actual movement controller can visit both finds and walk home in one click", () => {
  const terrain = {
    benches: world.BENCHES, boards: world.NOTICE_BOARDS, bamboo: world.BAMBOO,
    isHarvested: () => false, collision: checkCollision, findPath,
  };
  for (const hz of [30, 60]) {
    const controller = new PlayerController(terrain, RIVER_GATE);
    const itinerary = [STONE_BEACH, world.BRIDGES[0], LEAF_CLEARING, RIVER_GATE];
    let previous = RIVER_GATE;
    itinerary.forEach((end, i) => {
      const commands = { sit: 0, harvest: 0, emote: null, move: { x: end.x, z: end.z, requestId: i + 1 } };
      for (let frame = 0; frame < 30 * hz; frame++) {
        const { pose } = controller.step({ delta: 1 / hz, disabled: false, keys: EMPTY_PLAYER_KEYS, camera: RIVER_GATE, commands });
        assert.equal(checkCollision(pose.x, pose.z), false);
        assert.ok(Math.hypot(pose.x - previous.x, pose.z - previous.z) <= 5 / hz);
        previous = { ...pose };
      }
      assert.ok(Math.hypot(previous.x - end.x, previous.z - end.z) < 0.17);
    });
  }
});

test("both resident routines stay on dry ground or on the deck", () => {
  for (const id of RESIDENT_IDS) {
    for (let at = 0; at <= ROUTINE_SECONDS * 1000; at += 20) {
      const pose = residentAt(id, at);
      assert.equal(checkCollision(pose.x, pose.z), false, `${id} @ ${at}ms`);
    }
  }
});

test("the shared river bench seats a visitor alongside Repa and gives both a clear entrance", () => {
  const { RIVER_BENCH } = loadSource("src/constants/world/riverWalk.ts");
  const { RIVER_BENCH_SPEC, benchSeatPosition } = loadSource("src/constants/world/objects.ts");
  const { nearestSeat } = loadSource("src/domain/player/proximity.ts");
  const { PLAYER_ANIM } = loadSource("src/constants/playerAnimations.ts");
  const { residentScene } = loadSource("src/domain/residents.ts");
  const repa = residentAt("repa", 15000);
  const visitor = nearestSeat(RIVER_BENCH, repa.x, repa.z);
  assert.equal(repa.action, PLAYER_ANIM.SIT);
  assert.equal(repa.ry, RIVER_BENCH.rotation);
  assert.ok(Math.hypot(visitor.x - repa.x, visitor.z - repa.z) > 2.8);
  assert.equal(checkCollision(visitor.x, visitor.z), false);
  const reply = residentScene("repa", 15800, { resident: "repa", at: 14900, x: visitor.x, z: visitor.z });
  assert.equal(reply.action, PLAYER_ANIM.SIT);
  assert.equal(reply.ry, repa.ry);
  assert.ok(reply.line);
  assert.equal(residentAt("repa", 45000).action, PLAYER_ANIM.IDLE);
  for (const { slot, footrestTop } of Object.values(RIVER_BENCH_SPEC.seats)) {
    const p = benchSeatPosition(RIVER_BENCH, slot, RIVER_BENCH_SPEC.footrestZ);
    assert.equal(checkCollision(p.x, p.z, footrestTop - 0.02), true);
    assert.equal(checkCollision(p.x, p.z, footrestTop + 0.02), false);
  }
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { Raycaster, Vector3, Mesh, MeshBasicMaterial } from "three";
import { loadSource } from "./helpers/load-source.mjs";

const world = loadSource("src/constants/world/index.ts");
const { RIVER_GATE, STONE_BEACH, LEAF_CLEARING } = loadSource("src/constants/world/riverWalk.ts");
const { PETAL_LANDING_CENTER, petalCoursePoint, petalLaunchPosition } = loadSource("src/constants/world/petalLanding.ts");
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

test("the actual movement controller can reach the boat landing, both finds and home", () => {
  const terrain = {
    benches: world.BENCHES, boards: world.NOTICE_BOARDS, bamboo: world.BAMBOO,
    isHarvested: () => false, collision: checkCollision, findPath,
  };
  for (const hz of [30, 60]) {
    const controller = new PlayerController(terrain, RIVER_GATE);
    const itinerary = [PETAL_LANDING_CENTER, STONE_BEACH, world.BRIDGES[0], LEAF_CLEARING, RIVER_GATE];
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

test("the petal launch strip is walkable and the full crossing stays inside the river", () => {
  const { x, z } = PETAL_LANDING_CENTER;
  assert.ok(Math.abs(petalLaunchPosition(x, z) - 0.5) < 0.001);
  assert.equal(petalLaunchPosition(RIVER_GATE.x, RIVER_GATE.z), null);
  for (const position of [0, 0.3, 0.58, 0.8, 1]) {
    const launch = petalCoursePoint(position, 0);
    assert.equal(checkCollision(launch.x + 1.8, launch.z), false);
    assert.ok(Math.abs(petalLaunchPosition(launch.x + 1.8, launch.z) - position) < 0.001);
    for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
      const point = petalCoursePoint(position, progress);
      assert.equal(world.isRiverWater(point.x, point.z), true);
      assert.equal(petalLaunchPosition(point.x, point.z), null);
    }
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

const { WIND_SUMMIT, WIND_ASCENT, WIND_DESCENT, BEACH_TURN } = loadSource("src/constants/world/windPass.ts");
const { buildGroundGeometry } = loadSource("src/components/world/environment/groundGeometry.ts");

test("the rendered wind pass and the walking surface share every sampled slope", () => {
  const mesh = new Mesh(buildGroundGeometry(), new MeshBasicMaterial());
  const ray = new Raycaster();
  const down = new Vector3(0, -1, 0);
  assert.equal(world.zoneAt(WIND_SUMMIT.x, WIND_SUMMIT.z)?.id, "bamboo-wind-pass");
  assert.ok(world.walkSurfaceHeight(WIND_SUMMIT.x, WIND_SUMMIT.z) > 3);
  for (let dx = -13; dx <= 13; dx += 1.37) {
    for (let dz = -11; dz <= 11; dz += 1.41) {
      const x = WIND_SUMMIT.x + dx, z = WIND_SUMMIT.z + dz;
      ray.set(new Vector3(x, 9, z), down);
      const hit = ray.intersectObject(mesh)[0];
      assert.ok(hit);
      assert.ok(Math.abs(hit.point.y + 0.01 - world.walkSurfaceHeight(x, z)) < 1e-5);
    }
  }
  mesh.geometry.dispose();
  mesh.material.dispose();
});

test("clicks and forward-key walks complete the wind pass and beach circuit at 30/60 Hz", () => {
  const bridge = world.BRIDGES[0];
  const crossing = { x: bridge.x, z: bridge.z };
  const walk = [...WIND_ASCENT.slice(1), ...WIND_DESCENT.slice(1), crossing, ...BEACH_TURN];
  const willowTrail = world.ZONES.find(z => z.id === "willow-bend").stonePaths;
  const pathHome = [crossing, WIND_DESCENT.at(-1),
    ...willowTrail.slice(0, 2).map(({ end: [x, z] }) => ({ x, z }))];
  const terrain = { benches: world.BENCHES, bamboo: world.BAMBOO, boards: world.NOTICE_BOARDS,
    isHarvested: () => false, collision: checkCollision, findPath };
  for (const hz of [30, 60]) {
    for (const keyboard of [false, true]) {
      const controller = new PlayerController(terrain, { ...LEAF_CLEARING, ry: 0 });
      const itinerary = keyboard
        ? [...walk, ...BEACH_TURN.slice(0, -1).reverse(), ...pathHome]
        : [WIND_SUMMIT, STONE_BEACH, LEAF_CLEARING];
      let previous = { ...LEAF_CLEARING };
      let crossed = false;
      itinerary.forEach((goal, i) => {
        const keys = { ...EMPTY_PLAYER_KEYS, forward: keyboard };
        const commands = { move: keyboard ? null : { ...goal, requestId: i + 1 }, sit: 0, harvest: 0, emote: null };
        let height = world.walkSurfaceHeight(previous.x, previous.z);
        for (let frame = 0; frame < hz * 30; frame++) {
          const camera = { x: 2 * previous.x - goal.x, z: 2 * previous.z - goal.z };
          const { pose } = controller.step({ keys, commands, delta: 1 / hz, camera, disabled: false });
          const next = world.walkSurfaceHeight(pose.x, pose.z);
          assert.equal(checkCollision(pose.x, pose.z), false, JSON.stringify({ hz, keyboard, goal, pose }));
          assert.ok(Math.abs(height - next) < 3 / hz);
          if (world.isRiverWater(pose.x, pose.z)) {
            assert.ok(next > 0);
            crossed = true;
          }
          previous = { ...pose };
          height = next;
          if (Math.hypot(goal.x - pose.x, goal.z - pose.z) < 0.1) break;
        }
        assert.ok(Math.hypot(previous.x - goal.x, previous.z - goal.z) < 0.1,
          `${hz}Hz keyboard=${keyboard}, goal ${JSON.stringify(goal)}, ended ${JSON.stringify(previous)}`);
      });
      assert.ok(crossed);
    }
  }
});

test("one ground tap can reach the eave chime from the wind pass summit", () => {
  const { WIND_SUMMIT } = loadSource("src/constants/world/windPass.ts");
  const { WIND_CHIME } = loadSource("src/constants/world/village.ts");
  const approach = { x: WIND_CHIME.x, z: WIND_CHIME.z + 1.625 };
  const route = findPath(WIND_SUMMIT, approach);
  assert.deepEqual(route.at(-1), approach);
});

test("arrival sight lines stay clear of stone lanterns in both camera layouts", () => {
  const { ARRIVAL_VIEWS } = loadSource("src/constants/world/riverWalk.ts");
  for (const { position: [dx, , dz] } of Object.values(ARRIVAL_VIEWS)) {
    for (const lamp of world.LANTERNS) {
      const x = lamp.x - RIVER_GATE.x, z = lamp.z - RIVER_GATE.z;
      const t = (x * dx + z * dz) / (dx * dx + dz * dz);
      if (t <= 0 || t >= 1) continue;
      const clearance = Math.hypot(x - t * dx, z - t * dz);
      assert.ok(clearance > lamp.radius + (1 - t) * 0.95, "lamp overlaps the visitor");
    }
  }
});

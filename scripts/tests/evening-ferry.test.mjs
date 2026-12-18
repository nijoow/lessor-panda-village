import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSource } from "./helpers/load-source.mjs";

const cache = new Map();
const source = path => loadSource(path, {}, {}, cache);
const { usePlaceStore } = source("src/stores/placeStore.ts");
const { useMoveTargetStore } = source("src/stores/moveTargetStore.ts");
const { useSouvenirs } = source("src/stores/souvenirStore.ts");
const { nearbyPlaceTarget } = source("src/constants/world/places.ts");
const { MARSH_QUAY, VILLAGE_QUAY, MARSH_DECKS, marshCollision } = source("src/constants/world/marsh.ts");
const { findPath, isPathClear } = source("src/utils/pathfinder.ts");
const { checkCollision } = source("src/utils/collision.ts");
const { PlayerController, EMPTY_PLAYER_KEYS } = source("src/domain/player/controller.ts");

test("a solo visitor boards upstream and returns to the same reachable quay with their bag", () => {
  const visit = usePlaceStore.getState;
  const gate = visit().arrival;
  const board = at => {
    visit().setNearby(nearbyPlaceTarget(visit().placeId, at.x, at.z));
    visit().interact();
  };
  assert.ok(findPath(gate, VILLAGE_QUAY).length);
  assert.equal(checkCollision(VILLAGE_QUAY.x, VILLAGE_QUAY.z), false);
  assert.equal(nearbyPlaceTarget("village", -33.8, 28), null);
  useSouvenirs.getState().collect("foldingSketch");
  useMoveTargetStore.getState().requestMove(VILLAGE_QUAY.x, VILLAGE_QUAY.z);
  board(VILLAGE_QUAY);
  assert.equal(visit().placeId, "marsh");
  assert.equal(visit().arrival, MARSH_QUAY);
  assert.equal(visit().sailing, true);
  assert.equal(useMoveTargetStore.getState().request, null);
  assert.equal(marshCollision(MARSH_QUAY.x, MARSH_QUAY.z), false);
  board(MARSH_QUAY);
  assert.equal(visit().placeId, "village");
  assert.equal(visit().arrival, VILLAGE_QUAY);
  assert.ok(findPath(VILLAGE_QUAY, gate).length);
  assert.deepEqual(Array.from(useSouvenirs.getState().owned), ["foldingSketch"]);
});

for (const hz of [30, 60]) test(`marsh deck corners, water and the return walk at ${hz} Hz`, () => {
  const lookout = MARSH_DECKS.at(-1);
  const path = (a, b) => findPath(a, b, marshCollision);
  assert.deepEqual(Array.from(path(MARSH_QUAY, { x: 4, z: 0 })), []);
  assert.equal(isPathClear(MARSH_QUAY, lookout, marshCollision), false);
  const player = new PlayerController({
    benches: [], boards: [], bamboo: [], isHarvested: () => false,
    collision: marshCollision, findPath: path,
    placeTarget: (x,z) => nearbyPlaceTarget("marsh", x,z),
  }, MARSH_QUAY);
  let pose = MARSH_QUAY;
  let id = 0;
  for (const end of [lookout, MARSH_QUAY]) {
    let previous = pose;
    const route = path(pose, end);
    assert.ok(route.length > 1);
    for (const point of route) {
      assert.ok(isPathClear(previous, point, marshCollision));
      previous = point;
    }
    const move = { x: end.x, z: end.z, requestId: ++id };
    for (let i = 0; i < hz * 20; i++) {
      ({ pose } = player.step({ delta: 1/hz, camera: MARSH_QUAY, keys: EMPTY_PLAYER_KEYS, disabled: false,
        commands: { move, sit: 0, harvest: 0, emote: null } }));
    }
    assert.ok(Math.hypot(end.x - pose.x, end.z - pose.z) < 0.05);
  }
  const frame = player.step({ delta: 1/hz, camera: MARSH_QUAY, keys: { ...EMPTY_PLAYER_KEYS, interact: true },
    disabled: false, commands: { move: null, sit: 0, harvest: 0, emote: null } });
  assert.equal(frame.events.find(e => e.kind === "place")?.target, "sailBack");
});

test("procedural marsh scenery builds finite, single-material meshes within the full-scene triangle budget", () => {
  const { buildFerry, buildMooring } = source("src/components/world/marsh/ferryGeometry.ts");
  const { buildBankLantern, buildWalkway } = source("src/components/world/marsh/walkwayGeometry.ts");
  const { buildIslet, buildWillow, buildReeds, buildLilyRaft } = source("src/components/world/marsh/wetlandGeometry.ts");
  const { MARSH_LAMPS, MARSH_ISLETS, REED_BEDS } = source("src/constants/world/marsh.ts");
  let triangles = 0;
  for (const [build, copies] of [
    [buildWalkway, 1], [buildFerry, 1], [buildMooring, 1], [buildBankLantern, MARSH_LAMPS.length],
    [buildIslet, MARSH_ISLETS.length], [buildWillow, MARSH_ISLETS.length * 2],
    [buildReeds, REED_BEDS.length * 2], [buildLilyRaft, REED_BEDS.length],
  ]) {
    const mesh = build();
    assert.ok(mesh.boundingSphere.radius > 0, build.name);
    for (const key of ["position", "normal", "color"]) {
      assert.equal(mesh.attributes[key].count, mesh.attributes.position.count, build.name);
      assert.ok(mesh.attributes[key].array.every(Number.isFinite), build.name);
    }
    assert.equal(mesh.groups.length, 0, build.name);
    triangles += (mesh.index?.count ?? mesh.attributes.position.count) / 3 * copies;
    mesh.dispose();
  }
  assert.ok(triangles < 50000, `opaque modeled scenery: ${triangles} triangles`);
});

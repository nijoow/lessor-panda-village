import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSource } from "./helpers/load-source.mjs";

test("walk across the bridge, inspect each reachable prop, bring the single drawing back through the same door", () => {
  const cache = new Map();
  const storage = new Map();
  const localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k,v) => storage.set(k,v) };
  const source = path => loadSource(path, {}, { localStorage }, cache);
  const { usePlaceStore: places } = source("src/stores/placeStore.ts");
  const { useSouvenirs: bag } = source("src/stores/souvenirStore.ts");
  const { useMoveTargetStore: movement } = source("src/stores/moveTargetStore.ts");
  const { WORKSHOP_YARD, WORKSHOP_ROOM, WORKSHOP_PROPS, workshopCollision } = source("src/constants/world/workshop.ts");
  const { nearbyPlaceTarget } = source("src/constants/world/places.ts");
  const { findPath } = source("src/utils/pathfinder.ts");
  const { PlayerController, EMPTY_PLAYER_KEYS } = source("src/domain/player/controller.ts");
  const visit = places.getState;
  assert.ok(findPath(visit().arrival, WORKSHOP_YARD).length);
  movement.getState().requestMove(WORKSHOP_YARD.x, WORKSHOP_YARD.z);
  const enter = nearbyPlaceTarget("village", WORKSHOP_YARD.x, WORKSHOP_YARD.z);
  visit().setNearby(enter);
  visit().interact();
  assert.equal(visit().placeId, "workshop");
  assert.equal(visit().arrival, WORKSHOP_ROOM.arrival);
  assert.equal(movement.getState().request, null);
  let previous = visit().arrival;
  for (const id of ["sketch", "boat", "petals", "sketch"]) {
    const prop = WORKSHOP_PROPS[id];
    assert.equal(workshopCollision(prop.x, prop.z), true);
    const spot = { x: prop.x, z: prop.z + prop.depth / 2 + 0.5, ry: 0 };
    assert.ok(findPath(previous, spot, workshopCollision).length);
    const world = { benches: [], bamboo: [], boards: [], isHarvested: () => false,
      collision: workshopCollision, findPath, placeTarget: (x,z) => nearbyPlaceTarget(visit().placeId, x, z) };
    const player = new PlayerController(world, spot);
    const frame = player.step({ delta: 1/60, keys: { ...EMPTY_PLAYER_KEYS, interact: true },
      commands: { move: null, sit: 0, harvest: 0, emote: null }, camera: spot, disabled: false });
    const event = frame.events.find(e => e.kind === "place");
    assert.equal(event.target, id);
    visit().setNearby(event.target);
    visit().interact();
    assert.equal(visit().inspected, id);
    previous = spot;
  }
  assert.equal(workshopCollision(WORKSHOP_ROOM.width / 2, 0), true);
  assert.ok(findPath(previous, WORKSHOP_ROOM.arrival, workshopCollision).length);
  visit().setNearby(nearbyPlaceTarget("workshop", WORKSHOP_ROOM.arrival.x, WORKSHOP_ROOM.arrival.z));
  visit().interact();
  assert.equal(visit().placeId, "village");
  assert.equal(visit().arrival, WORKSHOP_YARD);
  assert.deepEqual(Array.from(bag.getState().owned), ["foldingSketch"]);
  bag.setState({ owned: [] });
  bag.getState().restore();
  assert.deepEqual(Array.from(bag.getState().owned), ["foldingSketch"]);
});

test("holding the entry key across a doorway cannot immediately trigger the return journey", () => {
  const { PlayerController, EMPTY_PLAYER_KEYS } = loadSource("src/domain/player/controller.ts");
  const { WORKSHOP_ROOM } = loadSource("src/constants/world/workshop.ts");
  const commands = { move: null, sit: 0, harvest: 0, emote: null };
  const keys = { ...EMPTY_PLAYER_KEYS, interact: true };
  const controller = new PlayerController({
    benches: [], boards: [], bamboo: [], isHarvested: () => false,
    collision: () => false, findPath: () => [], placeTarget: () => "exit",
  }, WORKSHOP_ROOM.arrival, { keys, commands });
  const step = keys => controller.step({ delta: 1/60, camera: WORKSHOP_ROOM.arrival, disabled: false, commands, keys });
  assert.equal(step(keys).events.length, 0);
  step(EMPTY_PLAYER_KEYS);
  assert.equal(step(keys).events[0].target, "exit");
});

test("procedural workshop interior builds finite, single-material meshes within mobile triangle budget", () => {
  const cache = new Map();
  const source = path => loadSource(path, {}, {}, cache);
  const {
    buildWorkshopFloor,
    buildWorkshopShell,
    buildWorkshopTextiles,
  } = source("src/components/world/workshop/architectureGeometry.ts");
  const {
    buildWorkshopFurniture,
    buildWorkshopAccents,
    buildWorkshopGlass,
    buildWorkshopLampShade,
  } = source("src/components/world/workshop/furnitureGeometry.ts");

  let triangles = 0;
  for (const build of [
    buildWorkshopFloor,
    buildWorkshopShell,
    buildWorkshopTextiles,
    buildWorkshopFurniture,
    buildWorkshopAccents,
    buildWorkshopGlass,
  ]) {
    const mesh = build();
    assert.ok(mesh.boundingSphere.radius > 0, build.name);
    for (const key of ["position", "normal", "color"]) {
      assert.equal(mesh.attributes[key].count, mesh.attributes.position.count, build.name);
      assert.ok(mesh.attributes[key].array.every(Number.isFinite), build.name);
    }
    assert.equal(mesh.groups.length, 0, build.name);
    triangles += (mesh.index?.count ?? mesh.attributes.position.count) / 3;
    mesh.dispose();
  }

  const shade = buildWorkshopLampShade();
  assert.ok(shade.boundingSphere.radius > 0, "buildWorkshopLampShade");
  assert.ok(shade.attributes.position.array.every(Number.isFinite), "buildWorkshopLampShade position");
  assert.ok(shade.attributes.normal.array.every(Number.isFinite), "buildWorkshopLampShade normal");
  triangles += (shade.index?.count ?? shade.attributes.position.count) / 3;
  shade.dispose();

  assert.ok(triangles > 1500 && triangles < 35000, `workshop interior triangles: ${triangles}`);
});

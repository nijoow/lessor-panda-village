import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSource } from "./helpers/load-source.mjs";

const { RIVERSIDE, NOTICE_BOARDS, BENCHES, BAMBOO } = loadSource("src/constants/world/index.ts");
const { RIVER_GATE } = loadSource("src/constants/world/riverWalk.ts");
const { checkCollision } = loadSource("src/utils/collision.ts");
const { findPath, isPathClear } = loadSource("src/utils/pathfinder.ts");
const { PlayerController, EMPTY_PLAYER_KEYS } = loadSource("src/domain/player/controller.ts");

const cottage = RIVERSIDE.houses[0];
const board = NOTICE_BOARDS.find((b) => b.placeId === "village:guestbook");
const frontOfBoard = {
  x: board.x + Math.sin(board.rotation) * 1.4,
  z: board.z + Math.cos(board.rotation) * 1.4,
};

function fromHouse(x, z) {
  const cos = Math.cos(cottage.rotation), sin = Math.sin(cottage.rotation);
  return {
    x: cottage.position[0] + cottage.scale * (x * cos + z * sin),
    z: cottage.position[2] + cottage.scale * (-x * sin + z * cos),
  };
}

test("river cottage walls, chest and mailbox block only their rotated footprints", () => {
  for (const [x, z, expected] of [
    [0, 0, true], [-0.82, 0.43, true], [0.85, 0.68, true],
    [-0.8, -0.8, false], [0, 1.12, false], [0.85, 1, false],
  ]) {
    const p = fromHouse(x, z);
    assert.equal(checkCollision(p.x, p.z), expected, `model point ${x}, ${z}`);
  }
});

test("the gate, cottage doorstep, mailbox and village guestbook remain connected", () => {
  assert.equal(checkCollision(board.x, board.z), true);
  let previous = RIVER_GATE;
  for (const destination of [fromHouse(0, 1.12), fromHouse(0.85, 1), frontOfBoard, fromHouse(0.85, 1)]) {
    const path = findPath(previous, destination);
    assert.ok(path.length > 0);
    for (const point of path) {
      assert.equal(checkCollision(point.x, point.z), false);
      assert.equal(isPathClear(previous, point), true);
      const samples = Math.ceil(Math.hypot(point.x - previous.x, point.z - previous.z) / 0.015);
      for (let i = 1; i <= samples; i++) {
        const t = i / samples;
        assert.equal(checkCollision(previous.x + (point.x - previous.x) * t, previous.z + (point.z - previous.z) * t), false);
      }
      previous = point;
    }
    assert.ok(Math.hypot(previous.x - destination.x, previous.z - destination.z) < 0.5);
  }
});

test("one click walks around the village fence and across the bridge in both directions", () => {
  const terrain = { benches: BENCHES, boards: NOTICE_BOARDS, bamboo: BAMBOO,
    isHarvested: () => false, collision: checkCollision, findPath };
  const mailbox = fromHouse(0.85, 1);
  for (const hz of [30, 60]) {
    const controller = new PlayerController(terrain, { ...mailbox, ry: 0 });
    for (const [i, destination] of [frontOfBoard, mailbox].entries()) {
      const commands = { move: { ...destination, requestId: i + 1 }, sit: 0, harvest: 0, emote: null };
      let arrived = false;
      for (let frame = 0; frame < 30 * hz; frame++) {
        const { pose } = controller.step({ delta: 1 / hz, commands, keys: EMPTY_PLAYER_KEYS,
          camera: mailbox, disabled: false });
        assert.equal(checkCollision(pose.x, pose.z), false);
        if (Math.hypot(pose.x - destination.x, pose.z - destination.z) < 0.01) {
          arrived = true;
          break;
        }
      }
      assert.ok(arrived, `leg ${i + 1} at ${hz} Hz`);
    }
  }
});

test("long custom routes still find a half-grid passage missed by the coarse search", () => {
  const blocked = (x, z) => x < 0 || x > 24 || z < 0 || z > 4 ||
    (x > 5.8 && x < 7.2 && Math.abs(z - 1.5) > 0.18);
  let previous = { x: 0.2, z: 0.2 };
  const destination = { x: 23.1, z: 0.2 };
  const path = findPath(previous, destination, blocked);
  assert.ok(path.length > 1);
  for (const point of path) {
    assert.equal(blocked(point.x, point.z), false);
    assert.ok(isPathClear(previous, point, blocked));
    previous = point;
  }
  assert.equal(previous, destination);
  const thinLane = (_x, z) => Math.abs(z - 0.22) > 0.02;
  const alongLane = { x: 22, z: 0.22 };
  assert.equal(findPath({ x: 0.1, z: 0.22 }, alongLane, thinLane)[0], alongLane);
});

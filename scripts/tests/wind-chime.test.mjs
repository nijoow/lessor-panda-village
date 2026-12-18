import test from "node:test";
import assert from "node:assert/strict";
import { loadSource } from "./helpers/load-source.mjs";

const { isLeaf, LEAF_IDS, hangingLeaves, recentDecorations, chimeChord } = loadSource("src/domain/windChime.ts");
const { chooseInteraction } = loadSource("src/domain/interaction.ts");
const { nearbyObjects } = loadSource("src/domain/player/proximity.ts");
const { WIND_CHIME } = loadSource("src/constants/world/village.ts");
const entry = n => ({ id: "00000000-0000-4000-8000-00000000000" + n, leaf: LEAF_IDS[n % 4], time: n });

test("leaf whitelist and seeded pentatonic voicing follow newest five leaves deterministically", () => {
  assert.ok(LEAF_IDS.every(isLeaf));
  for (const id of [null, "", "constructor", "toString", "__proto__", 1]) assert.equal(isLeaf(id), false);
  const entries = [entry(1), entry(4), entry(2), entry(0), entry(3), entry(5), entry(4)];
  const chord = list => chimeChord(hangingLeaves(recentDecorations(list)));
  assert.deepEqual(chord(entries), chord(entries.toReversed()));
  assert.deepEqual(Array.from(chord(entries), tone => tone.pitch), [493.88, 392, 659.25, 587.33, 493.88]);
  assert.equal(new Set(chimeChord(LEAF_IDS).map(t => t.overtone)).size, 4);
  assert.equal(hangingLeaves([]).length, 3);
});

test("offline cache restores bounded choices and handles corruption or denied storage", () => {
  const storage = new Map();
  const { readChimeCache, writeChimeCache } = loadSource("src/lib/windChime.ts", {}, {
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
  });
  writeChimeCache(Array.from({ length: 7 }, (_, i) => entry(i)));
  assert.deepEqual(Array.from(readChimeCache(), e => e.time), [6, 5, 4, 3, 2]);
  const [key] = storage.keys();
  storage.set(key, JSON.stringify([entry(2), null, { ...entry(7), leaf: "oops" }]));
  assert.equal(readChimeCache().length, 1);
  storage.set(key, "{");
  assert.equal(readChimeCache().length, 0);
  const denied = loadSource("src/lib/windChime.ts");
  assert.doesNotThrow(() => denied.writeChimeCache([entry(1)]));
  assert.equal(denied.readChimeCache().length, 0);
});

test("the village eave can be reached from the front and respects existing priorities", () => {
  const world = { benches: [], boards: [], bamboo: [], chime: WIND_CHIME };
  const near = nearbyObjects(world, WIND_CHIME.x, WIND_CHIME.z + 1.8);
  assert.equal(chooseInteraction(near), "chime");
  assert.equal(chooseInteraction({ ...near, board: 0 }), "guestbook");
  assert.equal(chooseInteraction({ ...near, bench: 0 }), "sit");
  assert.equal(chooseInteraction({ ...near, sitting: true }), "stand");
  assert.equal(chooseInteraction({ ...near, bamboo: 0 }), "chime");
  assert.equal(chooseInteraction(nearbyObjects(world, WIND_CHIME.x, WIND_CHIME.z + 3)), null);
});

test("pressing E on the walkable approach opens the chime once and respects a locked panel", () => {
  const { PlayerController, EMPTY_PLAYER_KEYS } = loadSource("src/domain/player/controller.ts");
  const { checkCollision } = loadSource("src/utils/collision.ts");
  const { findPath } = loadSource("src/utils/pathfinder.ts");
  const world = loadSource("src/constants/world/index.ts");
  const approach = { x: WIND_CHIME.x, z: WIND_CHIME.z + 1.8, ry: 0 };
  assert.equal(checkCollision(approach.x, approach.z, 0), false);
  const controller = new PlayerController({
    benches: world.BENCHES, boards: world.NOTICE_BOARDS, bamboo: world.BAMBOO,
    chime: WIND_CHIME, isHarvested: () => false, collision: checkCollision, findPath,
  }, approach);
  const input = { delta: 1 / 60, keys: { ...EMPTY_PLAYER_KEYS, interact: true }, camera: { x: 0, z: 10 },
    commands: { move: null, sit: 0, harvest: 0, emote: null }, disabled: false };
  assert.deepEqual(Array.from(controller.step(input).events, e => e.kind), ["chime"]);
  assert.equal(controller.step(input).events.length, 0);
  input.keys.interact = false;
  controller.step(input);
  input.keys.interact = true;
  assert.equal(controller.step({ ...input, disabled: true }).events.length, 0);
});

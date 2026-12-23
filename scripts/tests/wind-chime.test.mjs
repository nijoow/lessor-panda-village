import test from "node:test";
import assert from "node:assert/strict";
import { loadSource } from "./helpers/load-source.mjs";

const { villageGust, bellStrike, bellVolume, pendulumAngle } = loadSource("src/domain/windChime.ts");
const { WIND_CHIME } = loadSource("src/constants/world/village.ts");

test("one strike on each rising gust, independent of display refresh rate", () => {
  for (const hz of [30, 60, 120]) {
    const strikes = [];
    for (let i = 1; i <= hz * 260; i++) {
      const t = i / hz;
      if (!bellStrike((i - 1) / hz, t)) continue;
      assert.ok(villageGust(t) > 0.4 && villageGust(t) < villageGust(t + 0.1));
      if (strikes.length) assert.ok(t - strikes.at(-1) >= 15);
      assert.ok(pendulumAngle(t) > 0.38, "strike follows the pendulum");
      strikes.push(t);
    }
    assert.equal(strikes.length, 10);
    assert.equal(bellStrike(0, strikes[0]), false, "no delayed sound after tab suspension");
    assert.equal(bellStrike(strikes[0], strikes[0]), false);
  }
});

test("the eave is audible only nearby and never becomes an action", () => {
  const { x, z } = WIND_CHIME;
  assert.equal(bellVolume(x, z + 12), 0);
  assert.ok(bellVolume(x, z + 2) > bellVolume(x, z + 7));
  assert.ok(bellVolume(x, z + 7) > 0);
  const { chooseInteraction } = loadSource("src/domain/interaction.ts");
  const { nearbyObjects } = loadSource("src/domain/player/proximity.ts");
  const near = nearbyObjects({ benches: [], boards: [], bamboo: [] }, x, z + 1.8);
  assert.equal(chooseInteraction(near), null);
  assert.equal(chooseInteraction({ ...near, bamboo: 0 }), "harvest");
});

test("quiet or distant frames never load the bell and a late download cannot play it", async () => {
  let requests = 0, starts = 0, stops = 0;
  const { EaveBell } = loadSource("src/lib/eaveBell.ts", {}, {
    AbortController,
    fetch: async () => { requests++; return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) }; },
  });
  const ctx = {
    state: "suspended", currentTime: 1,
    createGain: () => ({ gain: { setTargetAtTime() {} }, connect() {}, disconnect() {} }),
    decodeAudioData: async () => ({}),
    createBufferSource: () => ({
      playbackRate: {}, connect() {}, disconnect() {},
      start() { starts++; }, stop() { stops++; },
    }),
  };
  const bell = new EaveBell(ctx, {});
  bell.update(1, true);
  ctx.state = "running";
  bell.update(0, true);
  assert.equal(requests, 0);
  bell.update(0.5, true);
  bell.update(0.5, false);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests, 1);
  assert.equal(starts, 0);
  bell.update(0.5, true);
  bell.update(0.5, true);
  assert.equal(starts, 1);
  bell.dispose();
  assert.equal(stops, 1);
});

test("pressing E beneath the eaves does not interrupt the walk", () => {
  const { PlayerController, EMPTY_PLAYER_KEYS } = loadSource("src/domain/player/controller.ts");
  const { checkCollision } = loadSource("src/utils/collision.ts");
  const { findPath } = loadSource("src/utils/pathfinder.ts");
  const world = loadSource("src/constants/world/index.ts");
  const approach = { x: WIND_CHIME.x, z: WIND_CHIME.z + 1.8, ry: 0 };
  assert.equal(checkCollision(approach.x, approach.z, 0), false);
  const controller = new PlayerController({
    benches: world.BENCHES, boards: world.NOTICE_BOARDS, bamboo: world.BAMBOO,
    isHarvested: () => false, collision: checkCollision, findPath,
  }, approach);
  const input = { delta: 1 / 60, keys: { ...EMPTY_PLAYER_KEYS, interact: true }, camera: { x: 0, z: 10 },
    commands: { move: null, sit: 0, harvest: 0, emote: null }, disabled: false };
  assert.equal(controller.step(input).events.length, 0);
  assert.equal(controller.step(input).events.length, 0);
  input.keys.interact = false;
  controller.step(input);
  input.keys.interact = true;
  assert.equal(controller.step({ ...input, disabled: true }).events.length, 0);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSource } from "./helpers/load-source.mjs";

const { RESIDENT_GESTURES, PLAYER_ANIM } = loadSource("src/constants/playerAnimations.ts");
const { gestureStart, residentAt, residentScene, readGreeting, preferredGreeting } = loadSource("src/domain/residents.ts");

test("each resident performs both gestures naturally, once per scheduled pause", () => {
  for (const [id, start, gesture] of [
    ["repa", 23000, "stretch"], ["repa", 39000, "lookAround"],
    ["remi", 16000, "lookAround"], ["remi", 52400, "stretch"],
  ]) {
    const length = 1000 * RESIDENT_GESTURES[gesture].seconds;
    for (const elapsed of [4, 525, length - 12]) {
      const pose = residentAt(id, start + elapsed);
      assert.equal(pose.action, gesture);
      assert.equal(pose.speed, 0);
      assert.ok(Math.abs(pose.actionSeconds * 1000 - elapsed) < .00001);
    }
    assert.equal(residentAt(id, start + length + 5).action, PLAYER_ANIM.IDLE);
  }
});

test("a cue delivered at the bench or while walking waits for a stationary full clip on both clients", () => {
  for (const [resident, at, gesture] of [
    ["repa", 79000, "stretch"], ["remi", 10000, "lookAround"], ["repa", 40500, "stretch"],
  ]) {
    const atCue = residentAt(resident, at);
    const input = { resident, at, x: atCue.x, z: atCue.z, gesture };
    const send = readGreeting(input, at);
    const start = gestureStart(resident, at, gesture);
    const stop = residentAt(resident, start + 1);
    assert.ok(send && Number.isFinite(start) && start >= at);
    const receive = readGreeting(input, start + 800);
    assert.ok(receive);
    for (const event of [send, receive]) {
      const pose = residentScene(resident, start + 800, event);
      assert.equal(pose.action, gesture);
      assert.equal(pose.speed, 0);
      assert.equal(pose.actionSeconds, .8);
      assert.deepEqual([pose.x, pose.z], [stop.x, stop.z]);
      if (start > at) assert.equal(residentScene(resident, at + 1, event).action, residentAt(resident, at + 1).action);
    }
    const end=start + 1000 * RESIDENT_GESTURES[gesture].seconds;
    assert.equal(readGreeting(input, end), null);
    assert.equal(residentScene(resident, end + 1, send).action, residentAt(resident, end + 1).action);
    assert.equal(readGreeting({ ...input, gesture: "missing" }, at), null);
    assert.equal(readGreeting({ ...input, x: atCue.x + 12 }, at), null);
    const alternate = { ...input, gesture: gesture === "stretch" ? "lookAround" : "stretch" };
    assert.deepEqual(preferredGreeting(input, alternate, at), preferredGreeting(alternate, input, at));
  }
});

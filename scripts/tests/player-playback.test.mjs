import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { loadSource } from "./helpers/load-source.mjs";

const { PlayerAnimationPlayback } = loadSource(
  "src/lib/player/PlayerAnimationPlayback.ts",
  { three: THREE },
);
const { PLAYER_ANIM } = loadSource("src/constants/playerAnimations.ts");
const testClips = Object.fromEntries(Object.values(PLAYER_ANIM).map(name => [name, name]));

function clip(name, from, to, duration = 1) {
  return new THREE.AnimationClip(name, duration, [
    new THREE.NumberKeyframeTrack("hips.position[y]", [0, duration], [from, to]),
  ]);
}

function harness(overrides = {}) {
  const root = new THREE.Group();
  const bone = new THREE.Bone();
  bone.name = "hips";
  root.add(bone);
  const playback = new PlayerAnimationPlayback([
    clip(PLAYER_ANIM.IDLE, 0, 1),
    clip(PLAYER_ANIM.WALK, 0, 1),
    clip(PLAYER_ANIM.RUN, 0, 1, 0.5),
    clip(PLAYER_ANIM.SIT, 5, 5),
    clip("sit-down", 1, 5, 0.2),
    clip("stand-up", 5, 1, 0.2),
    clip("jump", 10, 11),
  ], { clips: testClips, ...overrides });
  playback.attach(root);
  return { playback, root, bone };
}

test("repeated frame requests continue the clip instead of restarting it", () => {
  const { playback, bone } = harness();
  playback.play(PLAYER_ANIM.IDLE, 0);
  playback.update(0.25);
  playback.play(PLAYER_ANIM.IDLE, 0);
  playback.update(0.25);
  assert.equal(bone.position.y, 0.5);
  playback.detach();
  assert.equal(bone.position.y, 0, "release restores the original pose");
  assert.equal(playback.getPlaybackAction(), null);
});

test("legacy walking speed and model-specific overrides keep their multipliers", () => {
  const legacy = harness();
  legacy.playback.play(PLAYER_ANIM.WALK, 0);
  legacy.playback.update(0.2);
  assert.ok(Math.abs(legacy.bone.position.y - 0.4) < 1e-6);
  const candidate = harness({ timescales: { [PLAYER_ANIM.WALK]: 0.5 } });
  candidate.playback.play(PLAYER_ANIM.WALK, 0, 2);
  candidate.playback.update(0.2);
  assert.ok(Math.abs(candidate.bone.position.y - 0.2) < 1e-6);
});

test("phase-matched walk/run keep the supporting foot when Shift changes pace", () => {
  const { playback, bone } = harness({
    phaseMatchedLocomotion: true,
    timescales: { [PLAYER_ANIM.WALK]: 1, [PLAYER_ANIM.RUN]: 1 },
  });
  playback.play(PLAYER_ANIM.WALK, 0);
  playback.update(0.35);
  playback.play(PLAYER_ANIM.RUN, 0);
  playback.update(0);
  assert.ok(Math.abs(bone.position.y - 0.35) < 1e-6, 'run must not reset to its first step');
  playback.update(0.1);
  playback.play(PLAYER_ANIM.WALK, 0);
  playback.update(0);
  assert.ok(Math.abs(bone.position.y - 0.55) < 1e-6);
});

test("same walk action accepts a new speed multiplier without resetting time", () => {
  const { playback, bone } = harness({ timescales: { [PLAYER_ANIM.WALK]: 1 } });
  playback.play(PLAYER_ANIM.WALK, 0);
  playback.update(0.2);
  playback.play(PLAYER_ANIM.WALK, 0, 0.5);
  playback.update(0.2);
  assert.ok(Math.abs(bone.position.y - 0.3) < 1e-6);
});

test("unsupported animation stops the current clip and idle can resume", () => {
  const { playback, bone } = harness();
  playback.play(PLAYER_ANIM.IDLE, 0);
  playback.update(0.25);
  playback.play(PLAYER_ANIM.DANCE, 0);
  playback.update(0.25);
  assert.equal(playback.getPlaybackAction(), null);
  assert.equal(playback.getCurrentAction(), PLAYER_ANIM.IDLE);
  assert.equal(bone.position.y, 0);
  playback.play(PLAYER_ANIM.IDLE, 0);
  playback.update(0.25);
  assert.equal(bone.position.y, 0.25);
});

test("sit and stand transitions finish in their requested looping clips", () => {
  const { playback, bone } = harness({ transitions: { sit: "sit-down", stand: "stand-up" } });
  playback.play(PLAYER_ANIM.SIT, 0);
  for (let i = 0; i < 30; i++) playback.update(0.1);
  assert.equal(playback.getPlaybackAction(), PLAYER_ANIM.SIT);
  assert.equal(bone.position.y, 5);
  playback.play(PLAYER_ANIM.IDLE, 0);
  for (let i = 0; i < 10; i++) playback.update(0.1);
  assert.equal(playback.getPlaybackAction(), PLAYER_ANIM.IDLE);
  assert.ok(bone.position.y >= 0 && bone.position.y < 1);
});

test("interrupting a sit transition cannot later restart the abandoned pose", () => {
  const { playback, bone } = harness({ transitions: { sit: "sit-down", stand: "stand-up" } });
  playback.play(PLAYER_ANIM.SIT, 0);
  playback.update(0.05);
  playback.play(PLAYER_ANIM.WALK, 0);
  for (let i = 0; i < 10; i++) playback.update(0.1);
  assert.equal(playback.getPlaybackAction(), PLAYER_ANIM.WALK);
  assert.ok(bone.position.y >= 0 && bone.position.y < 1);
});

test("airborne motion clamps at its end and landing resumes the ground clip", () => {
  const { playback, bone } = harness({ airborneClip: "jump" });
  playback.play(PLAYER_ANIM.IDLE, 0, 1, true);
  playback.update(1.5);
  assert.equal(bone.position.y, 11);
  playback.update(1.5);
  assert.equal(bone.position.y, 11);
  playback.play(PLAYER_ANIM.IDLE, 0);
  playback.update(0.25);
  assert.equal(bone.position.y, 0.25);
});

test("cleanup and remount release the old root and allow the same request again", () => {
  const { playback, root, bone } = harness();
  playback.play(PLAYER_ANIM.IDLE, 0);
  playback.update(0.4);
  playback.detach();
  playback.play(PLAYER_ANIM.IDLE, 0);
  playback.update(0.4);
  assert.equal(bone.position.y, 0);
  playback.attach(root);
  playback.play(PLAYER_ANIM.IDLE, 0);
  playback.update(0.2);
  assert.ok(Math.abs(bone.position.y - 0.2) < 1e-6);
  playback.detach();
});

test("rapid pace and direction changes keep the displayed pose through interrupted blends", () => {
  const { playback, bone } = harness({
    phaseMatchedLocomotion: true,
    timescales: { [PLAYER_ANIM.WALK]: 1, [PLAYER_ANIM.RUN]: 1 },
  });
  playback.play(PLAYER_ANIM.WALK, 0);
  playback.update(.21);
  for (const next of [PLAYER_ANIM.RUN, PLAYER_ANIM.IDLE, PLAYER_ANIM.WALK, PLAYER_ANIM.RUN, PLAYER_ANIM.IDLE]) {
    const currentHeight = bone.position.y;
    playback.play(next, .18);
    playback.update(0);
    assert.ok(Math.abs(currentHeight - bone.position.y) < 1e-6, "no jump on retarget");
    playback.update(.037);
  }
  playback.update(.24);
  assert.equal(playback.getCurrentAction(), PLAYER_ANIM.IDLE);
  playback.detach();
});

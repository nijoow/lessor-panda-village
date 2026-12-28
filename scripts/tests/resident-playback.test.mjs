import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { loadPlayerRig, weightedFeet } from "./helpers/player-contacts.mjs";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { loadSource } from "./helpers/load-source.mjs";

const { PlayerAnimationPlayback } = loadSource("src/lib/player/PlayerAnimationPlayback.ts", { three: THREE });
const { ATELIER_RESIDENT_MODELS: RESIDENT_MODELS } = loadSource("src/lib/player/atelierModelProfiles.ts");
const { residentAt, residentScene } = loadSource("src/domain/residents.ts");
const { PLAYER_ANIM } = loadSource("src/constants/playerAnimations.ts");

async function loadRig(id, handheld) {
  return loadPlayerRig(RESIDENT_MODELS[id][handheld ? "compact" : "hero"].urls[0]);
}

function viewer(id, gltf, interval = 0, tier = "hero") {
  const profile = RESIDENT_MODELS[id][tier];
  const root = clone(gltf.scene);
  const bones = new Map();
  let face;
  root.traverse(node => {
    if (node.isBone) bones.set(node.name, node);
    if (node.isSkinnedMesh && node.morphTargetDictionary) face = node;
  });
  const playback = new PlayerAnimationPlayback(gltf.animations, profile);
  playback.attach(root);
  let lastTime = null, pending = 0, corrections = 0;
  return { root, bones, face, playback, get corrections() { return corrections; },
    render(now, greeting) {
      const scene = residentScene(id, now, greeting);
      const delta = lastTime === null ? 0 : (now - lastTime) / 1000;
      pending += Math.max(0, Math.min(0.1, delta));
      if (pending >= interval) { playback.update(pending); pending = 0; }
      const walk = scene.action === PLAYER_ANIM.WALK;
      if (playback.playResident(scene.action, walk ? scene.speed / profile.speeds.walk : 1,
        walk ? scene.walkDistance / profile.speeds.walk : scene.actionSeconds,
        pending, lastTime === null || delta > 0.35, scene.standingUp)) { corrections++; pending = 0; }
      lastTime = now;
      return scene.action;
    } };
}

function assertMatchingBones(first, other, maxAngle = 0.015) {
  assert(first.bones.size >= 19);
  assert.equal(first.bones.size, other.bones.size);
  for (const [name, bone] of first.bones) {
    const counterpart = other.bones.get(name);
    const angle = bone.quaternion.angleTo(counterpart.quaternion);
    assert(angle < maxAngle, name + " rotation differs by " + angle);
    assert(bone.position.distanceTo(counterpart.position) < 0.01, name + " translation differs");
  }
}

test("desktop and handheld Remi rigs join or resume at the same authored gait, dance and wave phase", async () => {
  const [desktop, phone] = await Promise.all([loadRig("remi", false), loadRig("remi", true)]);
  const a = viewer("remi", desktop), b = viewer("remi", phone, 0, "compact");
  for (let t = 8000; t <= 10400; t += 20) a.render(t);
  assert.equal(b.render(10400), PLAYER_ANIM.WALK);
  assertMatchingBones(a, b);
  assert.equal(a.corrections, 1, "the continuous walker must not seek each frame");
  const distant = viewer("remi", phone, 1 / 6, "compact");
  for (let t = 8000; t <= 10400; t += 20) distant.render(t);
  assert.equal(distant.corrections, 1, "6 Hz mixer updates must keep their budget");
  distant.playback.detach();

  for (let t = 10420; t <= 31520; t += 20) a.render(t);
  assert.equal(b.render(31520), PLAYER_ANIM.DANCE);
  assertMatchingBones(a, b);

  const beforeWave = residentAt("remi", 55500);
  const greeting = { resident: "remi", at: 55500, x: beforeWave.x + 1, z: beforeWave.z };
  for (let t = 31540; t <= 56760; t += 20) a.render(t, t >= greeting.at ? greeting : undefined);
  assert.equal(b.render(56760, greeting), PLAYER_ANIM.WAVE);
  assertMatchingBones(a, b);
  for (const who of [a, b]) who.playback.detach();
});

test("a late Repa viewer joins the sit-down transition or the seated loop at the current pose", async () => {
  const [desktop, phone] = await Promise.all([loadRig("repa", false), loadRig("repa", true)]);
  const a = viewer("repa", desktop), b = viewer("repa", phone, 0, "compact");
  for (let t = 71500; t <= 72320; t += 20) a.render(t);
  assert.equal(b.render(72320), PLAYER_ANIM.SIT);
  assertMatchingBones(a, b);
  for (let t = 72340; t <= 79500; t += 20) a.render(t);
  assert.equal(b.render(79500), PLAYER_ANIM.SIT);
  assertMatchingBones(a, b);
  for (let t = 79520; t <= 80520; t += 20) a.render(t);
  b.render(80520);
  assertMatchingBones(a, b);
  for (const who of [a, b]) who.playback.detach();
});

test("a visitor joining a requested performance sees the same head, wrists and face on the compact rig", async () => {
  for (const [id, at, gesture] of [["repa", 44000, "stretch"], ["remi", 19000, "lookAround"]]) {
    const [full, compact] = await Promise.all([loadRig(id, false), loadRig(id, true)]);
    const earlier = viewer(id, full), later = viewer(id, compact, 0, "compact"), resident = residentAt(id, at);
    const cue = { resident: id, at, x: resident.x, z: resident.z, gesture };
    for (let t=at-400; t<=at+1000; t+=20) earlier.render(t, t>=at ? cue : undefined);
    assert.equal(later.render(at+1000, cue),gesture);
    assertMatchingBones(earlier,later);
    assert.ok(earlier.face.morphTargetInfluences.some(w => w > .15));
    assert.ok(earlier.face.morphTargetInfluences.every((w,i) =>
      Math.abs(w-later.face.morphTargetInfluences[i]) < .015));
    earlier.playback.detach(); later.playback.detach();
  }
});

const yawDistance = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

test("stop turns, bench transfers and the routine seam are continuous on the shared clock", () => {
  for (const id of ["repa", "remi"]) {
    let previous = residentAt(id, -10);
    for (let now = 0; now <= 80000; now += 10) {
      const pose = residentAt(id, now);
      assert.ok(yawDistance(pose.ry, previous.ry) <= .045, id + " turn at " + now);
      assert.ok(Math.hypot(pose.x - previous.x, pose.z - previous.z) < .024);
      assert.ok(Math.abs(pose.height - previous.height) < .013);
      assert.ok(Math.abs(pose.speed - previous.speed) < .045);
      previous = pose;
    }
  }
});

test("a walking wave brakes, turns, and rejoins at the same position and velocity", () => {
  const now = 8500, who = "remi", before = residentAt(who, now);
  const greeting = { resident: who, at: now, x: before.x, z: before.z + .5 };
  let previous = before;
  for (let t = now + 1; t <= now + 3400; t++) {
    const pose = residentScene(who, t, greeting);
    const measured = Math.hypot(pose.x - previous.x, pose.z - previous.z) * 1000;
    assert.ok(Math.abs(measured - (previous.speed + pose.speed) / 2) < .0001);
    assert.ok(Math.abs(pose.speed - previous.speed) < .016);
    assert.ok(yawDistance(pose.ry, previous.ry) < .006);
    previous = pose;
  }
  assert.deepEqual(previous, residentAt(who, now + 3400));
});

const { RIVER_BENCH_SPEC } = loadSource("src/constants/world/objects.ts");
const { REPA_BENCH_SEAT } = loadSource("src/constants/world/riverWalk.ts");

function footrestGaps(root, feet, pose) {
  root.position.set(pose.x, pose.height, pose.z);
  root.rotation.y = pose.ry;
  root.updateMatrixWorld(true);
  const point = new THREE.Vector3();
  const boardZ = REPA_BENCH_SEAT.z + RIVER_BENCH_SPEC.frontOffset - RIVER_BENCH_SPEC.footrestZ;
  return feet.map(foot => {
    let sole = Infinity;
    for (const [mesh, index] of foot) {
      mesh.getVertexPosition(index, point).applyMatrix4(mesh.matrixWorld);
      if (Math.abs(point.x - REPA_BENCH_SEAT.x) <= RIVER_BENCH_SPEC.footrestWidth / 2 &&
          Math.abs(point.z - boardZ) <= RIVER_BENCH_SPEC.footrestDepth / 2)
        sole = Math.min(sole, point.y);
    }
    return sole - RIVER_BENCH_SPEC.seats.repa.footrestTop;
  });
}

test("both tiers plant their paws through bench transfers and play the same face and joints through a wave return", async () => {
  for (const id of ["repa", "remi"]) {
    const [full, compact] = await Promise.all([loadRig(id, false), loadRig(id, true)]);
    const a = viewer(id, full), b = viewer(id, compact, 0, "compact");
    const feet = weightedFeet(a.root), compactFeet = weightedFeet(b.root);
    const target = residentAt(id, 8500);
    const cue = { resident: id, at: 8500, x: target.x, z: target.z + .5 };
    const windows = id === "repa" ? [[16000, 18740], [70200, 73000]] : [[8300, 12100]];
    for (const [start, end] of windows) {
      for (let now = start; now <= end; now += 20) {
        const greeting = id === "remi" ? cue : undefined;
        a.render(now, greeting);
        b.render(now, greeting);
        assertMatchingBones(a, b, .001);
        assert.ok(a.face.morphTargetInfluences.every((w, i) =>
          Math.abs(w - b.face.morphTargetInfluences[i]) < .001));
        const pose = residentAt(id, now);
        if (id === "repa") {
          const gaps = footrestGaps(a.root, feet, pose);
          const compactGaps = footrestGaps(b.root, compactFeet, pose);
          for (const support of [Math.min(...gaps), Math.min(...compactGaps)]) {
            assert.ok(support > -.016, "paw inside the footrest at " + now);
            if (pose.standingUp || pose.action === PLAYER_ANIM.SIT)
              assert.ok(Math.abs(support) < .02, "lost the supporting paw at " + now);
          }
          if (pose.standingUp || pose.action === PLAYER_ANIM.SIT) {
            for (const [i, gap] of gaps.entries())
              assert.ok(Math.abs(gap - compactGaps[i]) < .002, "planted feet diverged at " + now);
          }
        }
      }
    }
    a.playback.detach(); b.playback.detach();
  }
});

test("a wave fade can be interrupted without resetting weights or flashing the bind pose", () => {
  const root = new THREE.Group();
  const clips = [PLAYER_ANIM.IDLE, PLAYER_ANIM.WAVE].map((name, i) =>
    new THREE.AnimationClip(name, 2, [new THREE.NumberKeyframeTrack(".position[y]", [0, 2], [i, i])]));
  const profile = { ...RESIDENT_MODELS.remi.hero, clips: Object.fromEntries(clips.map(c => [c.name, c.name])) };
  const mixer = new PlayerAnimationPlayback(clips, profile);
  mixer.attach(root);
  mixer.playResident(PLAYER_ANIM.IDLE, 1, 0, 0, true);
  mixer.playResident(PLAYER_ANIM.WAVE, 1, 0, 0, false);
  mixer.update(.1);
  assert.ok(Math.abs(root.position.y - .5) < 1e-6);
  mixer.playResident(PLAYER_ANIM.IDLE, 1, .1, 0, false);
  assert.ok(Math.abs(root.position.y - .5) < 1e-6);
  let previous = root.position.y;
  for (let i = 0; i < 40; i++) {
    mixer.update(.01);
    assert.ok(root.position.y <= previous && previous - root.position.y < .021);
    previous = root.position.y;
  }
  assert.equal(root.position.y, 0);
  mixer.detach();
});

test("a wave spanning the shared footrest acknowledges the visitor without interrupting either transfer", () => {
  for (const at of [15400, 69800]) {
    const { x, z } = residentAt("repa", at);
    const cue = { resident: "repa", at, x, z };
    for (let now = at + 620; now < at + 3400; now += 20) {
      const routine = residentAt("repa", now);
      const greeting = residentScene("repa", now, cue);
      assert.deepEqual({ ...greeting, line: routine.line }, { ...routine });
    }
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { encodeGlb, readGlb } from "../lib/glb.mjs";
import { loadSource } from "./helpers/load-source.mjs";

const { PlayerAnimationPlayback } = loadSource("src/lib/player/PlayerAnimationPlayback.ts", { three: THREE });
const { STRIDE_V92_REPA_MODEL, STRIDE_V92_REMI_MODEL } = loadSource("src/lib/player/canonModelProfiles.ts");
const { residentAt, residentScene } = loadSource("src/domain/residents.ts");
const { PLAYER_ANIM } = loadSource("src/constants/playerAnimations.ts");

async function loadRig(id, handheld) {
  const name = id === "remi" ? "Remi" : "Repa";
  const path = "public/models/player/canon-stride-v9.2/" + (handheld ? "distance/" : "") + name + ".glb";
  const { json, bin } = readGlb(path);
  // Keep the shipped skeleton, geometry, weights, and animation tracks; the Node mixer needs no GPU textures.
  delete json.images;
  delete json.textures;
  delete json.materials;
  for (const mesh of json.meshes) for (const primitive of mesh.primitives) delete primitive.material;
  const bytes = encodeGlb({ json, bin });
  return new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), "");
}

function viewer(id, gltf, interval = 0) {
  const profile = id === "remi" ? STRIDE_V92_REMI_MODEL : STRIDE_V92_REPA_MODEL;
  const root = clone(gltf.scene);
  const bones = new Map();
  root.traverse(node => { if (node.isBone) bones.set(node.name, node); });
  const playback = new PlayerAnimationPlayback(gltf.animations, profile);
  playback.attach(root);
  let lastTime = null, pending = 0, corrections = 0;
  return { bones, playback, get corrections() { return corrections; },
    render(now, greeting) {
      const scene = residentScene(id, now, greeting);
      const delta = lastTime === null ? 0 : (now - lastTime) / 1000;
      pending += Math.max(0, Math.min(0.1, delta));
      if (pending >= interval) { playback.update(pending); pending = 0; }
      const walk = scene.action === PLAYER_ANIM.WALK;
      if (playback.playResident(scene.action, walk ? scene.speed / profile.speeds.walk : 1,
        walk ? scene.walkDistance / profile.speeds.walk : scene.actionSeconds,
        pending, lastTime === null || delta > 0.35)) { corrections++; pending = 0; }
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
  const a = viewer("remi", desktop), b = viewer("remi", phone);
  for (let t = 8000; t <= 10400; t += 20) a.render(t);
  assert.equal(b.render(10400), PLAYER_ANIM.WALK);
  assertMatchingBones(a, b);
  assert.equal(a.corrections, 1, "the continuous walker must not seek each frame");
  const distant = viewer("remi", phone, 1 / 6);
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
  const a = viewer("repa", desktop), b = viewer("repa", phone);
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

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { AnimationMixer } from "three";
import urls from "../../src/constants/visitorLods.json" with { type: "json" };
import { readGlb } from "../lib/glb.mjs";
import { jointNames, triangles, validatePlayerLod } from "../lib/player-lod.mjs";
import { loadSource } from "./helpers/load-source.mjs";
import { loadPlayerRig, measureBench, measureGait, soleHeights, weightedFeet } from "./helpers/player-contacts.mjs";

const { ACTIVE_PLAYER_MODEL: visitor } = loadSource("src/domain/player/modelProfile.ts");
const publicAsset = (url) => new URL("../../public" + url.split("?")[0], import.meta.url);
const near = readGlb(publicAsset(visitor.urls[0]));
const budgets = { medium: 6200, far: 2200 };

function activeJoints(mesh) {
  const bones = new Set();
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  for (let i = 0; i < skinIndex.count; i++) {
    for (let j = 0; j < 4; j++) {
      if (skinWeight.getComponent(i, j) > 0) bones.add(skinIndex.getComponent(i, j));
    }
  }
  return bones;
}

for (const [level, budget] of Object.entries(budgets)) {
  test(`Classic ${level} ships compact geometry compatible with the active skin and coat`, async () => {
    const lod = readGlb(publicAsset(urls[level]));
    const hash = createHash("sha256").update(lod.glb).digest("hex").slice(0, 12);
    assert.equal(urls[level].split("?v=")[1], hash);
    validatePlayerLod(near.json, lod, visitor.remoteLods.meshName);
    assert.deepEqual(jointNames(lod.json), jointNames(near.json));
    assert.ok(triangles(lod.json) <= budget);
    assert.equal(lod.json.accessors.length, 7, "five vertex attributes, indices and inverse bind matrices");
    assert.ok(!lod.json.images && !lod.json.textures && !lod.json.materials && !lod.json.animations);

    const [original, reduced] = await Promise.all([loadPlayerRig(visitor.urls[0]), loadPlayerRig(urls[level])]);
    const body = original.scene.getObjectByName(visitor.remoteLods.meshName);
    const candidate = reduced.scene.getObjectByName(visitor.remoteLods.meshName);
    assert.deepEqual(activeJoints(candidate), activeJoints(body));
    assert.deepEqual(candidate.skeleton.boneInverses, body.skeleton.boneInverses);

    // Use exactly the original animated skeleton, mirroring a live LOD switch.
    body.geometry = candidate.geometry;
    const clip = (name) => original.animations.find((action) => action.name === name);
    const gait = measureGait(original.scene, clip("RepaWalk"), 41);
    assert.ok(gait.supportRange.every((y) => Math.abs(y) < 0.001));
    for (const [, raised] of [gait.leftRange, gait.rightRange]) assert.ok(raised > 0.035);
    const bench = measureBench(original.scene, clip("RepaSit"), "visitor", 11);
    for (const range of [bench.leftFootGapRange, bench.rightFootGapRange]) {
      assert.ok(range.every((y) => Math.abs(y) < 0.005));
    }
    assert.ok(bench.rumpGapRange.every(y => Math.abs(y) < 0.008), "hips stay supported on the shared seat");
    assert.equal(bench.tailVertexSamplesInsideBoard, 0);
    const feet = weightedFeet(original.scene);
    const mixer = new AnimationMixer(original.scene);
    mixer.clipAction(clip("RepaWave")).play();
    for (const phase of [0, 0.25, 0.5, 0.75]) {
      mixer.setTime(phase * clip("RepaWave").duration);
      original.scene.updateMatrixWorld(true);
      assert.ok(soleHeights(feet).every((y) => Math.abs(y + visitor.waveRootOffset) < 0.001));
    }
  });
}

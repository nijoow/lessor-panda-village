import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { AnimationMixer, LoopOnce, Vector3 } from "three";
import { readGlb } from "../lib/glb.mjs";
import { loadSource } from "./helpers/load-source.mjs";
import { loadPlayerRig, measureBench, measureGait, soleHeights, weightedFeet } from "./helpers/player-contacts.mjs";

const { ATELIER_RESIDENT_MODELS, residentTier } = loadSource("src/lib/player/atelierModelProfiles.ts");
const transfers = JSON.parse(readFileSync("src/constants/playerTransferFiles.json", "utf8"));
const expressions = ["BrowUp", "Smile", "MouthRound", "JawOpen", "Blink.L", "Blink.R"];
const actions = ["Dance", "Idle", "Jump", "LookAround", "Run", "Sit", "SitDown", "StandUp", "Stretch", "Walk", "Wave"];

test("resident distance changes leave a hysteresis gap for the current rig", () => {
  assert.equal(residentTier("hero", 39 ** 2), "compact");
  assert.equal(residentTier("compact", 29 ** 2), "hero");
  for (const tier of ["hero", "compact"]) {
    for (const distance of [30, 34, 38]) assert.equal(residentTier(tier, distance ** 2), tier);
  }
});

for (const id of ["repa", "remi"]) {
  const name = id === "repa" ? "Repa" : "Remi";
  test(`${name} keeps a complete synchronized rig and a smaller distance asset`, async () => {
    const models = ATELIER_RESIDENT_MODELS[id];
    const controls = new Set();
    const counts = [];
    let hero;
    for (const tier of ["hero", "compact"]) {
      const url = new URL(models[tier].urls[0], "http://localhost");
      assert.ok(transfers.includes(url.pathname.slice("/models/player/".length)));
      const { json, glb } = readGlb("public" + url.pathname);
      assert.equal(url.searchParams.get("v"), createHash("sha256").update(glb).digest("hex").slice(0, 12));
      assert.equal(json.skins.length, 1);
      assert.equal(json.meshes.flatMap(m => m.primitives).length, 2);
      assert.equal(json.images.length, 1);
      assert.ok(json.images[0].bufferView !== undefined);
      const tris = json.meshes.reduce((total, m) => total + json.accessors[m.primitives[0].indices].count / 3, 0);
      assert.ok(tris <= (id === "repa" ? 70000 : 80000));
      counts.push(tris);
      const { scene, animations } = await loadPlayerRig(models[tier].urls[0]);
      const coat = scene.getObjectByName(name + "Coat");
      const face = scene.getObjectByName(name + "Face");
      assert.ok(coat.isSkinnedMesh && face.isSkinnedMesh);
      assert.deepEqual(Object.keys(face.morphTargetDictionary), expressions);
      assert.deepEqual(animations.map(c => c.name).sort(), actions.map(a => name + a));
      for (const clip of animations) {
        assert.ok(clip.duration > 0);
        if (clip.name === name + "Jump") assert.ok(Math.abs(clip.duration - 1.2) < 1e-5);
        const weights = clip.tracks.find(t => t.name === name + "Face.morphTargetInfluences");
        assert.equal(weights.getValueSize(), expressions.length);
        weights.values.forEach((v, i) => {
          assert.ok(v >= 0 && v <= 1);
          if (v > 0.05) controls.add(expressions[i % expressions.length]);
        });
        if (hero) {
          const reference = hero.find(c => c.name === clip.name);
          assert.equal(reference.tracks.length, clip.tracks.length);
          const tracks = new Map(reference.tracks.map(t => [t.name, t]));
          for (const track of clip.tracks) {
            const other = tracks.get(track.name);
            assert.deepEqual(track.times, other.times);
            assert.deepEqual(track.values, other.values);
          }
        }
      }
      if (!hero) hero = animations;
      const find = action => animations.find(c => c.name === name + action);
      for (const action of ["Walk", "Run"]) {
        const gait = measureGait(scene, find(action), 141);
        assert.ok(gait.supportRange[0] >= -0.002, "sole penetrates ground");
        if (action === "Walk") assert.ok(gait.supportRange[1] < 0.002);
        for (const foot of [gait.leftRange, gait.rightRange]) assert.ok(foot[1] > 0.04);
      }
      if (id === "repa") {
        const seat = measureBench(scene, find("Sit"), "repa", 11);
        assert.ok(seat.rumpGapRange.every(x => Math.abs(x) < .008));
        assert.ok([...seat.leftFootGapRange, ...seat.rightFootGapRange].every(x => Math.abs(x) < .005));
        assert.equal(seat.tailVertexSamplesInsideBoard, 0);
      }
      const mixer = new AnimationMixer(scene);
      mixer.clipAction(find("Wave")).play();
      mixer.setTime(.8);
      assert.ok(face.morphTargetInfluences[face.morphTargetDictionary.Smile] > .3);
      mixer.stopAllAction();
      mixer.uncacheRoot(scene);
    }
    assert.equal(controls.size, expressions.length);
    assert.ok(counts[1] < counts[0] * .65);
  });
}

// Compare the same rest-space point on either side of the shoulder joint. A moving
// clavicle alone does not prove the upper sleeve stays next to the ribcage.
function checkResidentMotion(scene, clips, name) {
  const mixer = new AnimationMixer(scene);
  const pelvis = scene.getObjectByName("pelvis");
  const { skeleton } = scene.getObjectByName(name + "Coat");
  const feet = weightedFeet(scene);
  const origin = new Vector3(.435, 1.10, .016);
  function socketOn(boneName) {
    const bone = skeleton.getBoneByName(boneName);
    const rest = origin.clone().applyMatrix4(skeleton.boneInverses[skeleton.bones.indexOf(bone)]);
    return () => rest.clone().applyMatrix4(bone.matrixWorld);
  }
  const shoulder = socketOn("upper_armR");
  const chest = socketOn("spine");
  function sample(label, inspect) {
    const clip = clips.find(c => c.name === name + label);
    const action = mixer.clipAction(clip).setLoop(LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    for (let frame = 0; frame <= Math.round(clip.duration * 100); frame++) {
      mixer.setTime(Math.min(frame / 100, clip.duration));
      scene.updateMatrixWorld(true);
      inspect(frame, pelvis.getWorldPosition(new Vector3()));
    }
    mixer.stopAllAction();
  }

  sample("Wave", frame => {
    assert.ok(shoulder().distanceTo(chest()) < .09, `shoulder drift at ${frame}`);
  });
  for (const [label, maxY, maxX] of [["Walk", .03, .05], ["Run", .06, .05]]) {
    const x = [], y = [];
    sample(label, (_, position) => {
      x.push(position.x);
      y.push(position.y);
    });
    const bounce = Math.max(...y) - Math.min(...y);
    assert.ok(bounce > .01 && bounce < maxY, `${label} vertical travel ${bounce}`);
    assert.ok(Math.max(...x) - Math.min(...x) < maxX, `${label} side swing`);
  }

  const jump = [];
  sample("Jump", (frame, position) => {
    const soles = soleHeights(feet);
    jump.push(position.y);
    if (frame <= 20 || frame >= 98) {
      assert.ok(soles.every(y => Math.abs(y) < .002), `ungrounded at ${frame}`);
    } else {
      assert.ok(soles.every(y => y > .001), `lost flight at ${frame}`);
    }
  });
  assert.ok(jump[13] < jump[0] - .045 && jump[20] > jump[0], "preload and push off");
  assert.ok(jump[59] > jump[0] + 1.5, "authored flight");
  assert.ok(jump[105] < jump[0] - .04, "absorb landing");
  assert.ok(Math.abs(jump[0] - jump[120]) < .001, "return to rest");
  mixer.uncacheRoot(scene);
}

for (const id of ["repa", "remi"]) {
  for (const tier of ["hero", "compact"]) {
    test(`${id} ${tier} anchors the waving arm, controls hip sway and lands after a crouched jump`, async () => {
      const profile = ATELIER_RESIDENT_MODELS[id][tier];
      const { scene, animations } = await loadPlayerRig(profile.urls[0]);
      checkResidentMotion(scene, animations, id === "repa" ? "Repa" : "Remi");
    });
  }
}

import assert from "node:assert/strict";
import {test} from "node:test";
import * as THREE from "three";
import {loadSource} from "./helpers/load-source.mjs";

const {PortraitPoseOverride} = loadSource("src/lib/player/portraitExpressions.ts", {three:THREE});
test("switching off manual expression while paused restores the exact baked face", () => {
  const root = new THREE.Group();
  const face = new THREE.Mesh();
  face.name = "Face";
  face.morphTargetDictionary = {Smile:0,JawOpen:1};
  face.morphTargetInfluences = [0,0];
  root.add(face);
  const clip = new THREE.AnimationClip("Talk", 1, [
    new THREE.NumberKeyframeTrack("Face.morphTargetInfluences", [0,1], [0,.1,.6,.5]),
  ]);
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clip).play();mixer.setTime(.5);
  const baked = [...face.morphTargetInfluences];
  const override = new PortraitPoseOverride(root);
  override.apply({Smile:1,JawOpen:0,BrowUp:0,MouthRound:0,"Blink.L":0,"Blink.R":0});
  assert.deepEqual(face.morphTargetInfluences,[1,0]);
  override.restore();mixer.setTime(.5);
  assert.deepEqual(face.morphTargetInfluences,baked);
  mixer.setTime(.75);assert.ok(face.morphTargetInfluences[0]>baked[0]);
});

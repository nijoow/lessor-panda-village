import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { loadSource } from "./helpers/load-source.mjs";
import { loadPlayerRig, measureBench, measureChestStrap, measureGait, weightedFeet, soleHeights } from "./helpers/player-contacts.mjs";

const { CURRENT_PLAYER_MODEL: current, NEUTRAL_REVIEW_MODEL: candidate, resolveModelClip, modelBodyOffset } = loadSource("src/domain/player/modelProfile.ts");
const { PLAYER_ANIM } = loadSource("src/constants/playerAnimations.ts");

test("default keeps the existing rig and all six game animation mappings", () => {
  assert.equal(current.renderer, "legacy");
  assert.equal(current.urls[0], "/models/player/base.glb");
  assert.equal(current.scale, 0.01);
  for (const action of Object.values(PLAYER_ANIM)) {
    assert.equal(resolveModelClip(current, action), action);
    assert.equal(modelBodyOffset(current, action), 0);
  }
});

test("candidate only maps its own idle; legacy motion is explicitly unsupported", () => {
  assert.equal(resolveModelClip(candidate, PLAYER_ANIM.IDLE), "RepaSoftIdle");
  for (const action of Object.values(PLAYER_ANIM).filter(x => x !== PLAYER_ANIM.IDLE)) {
    assert.equal(resolveModelClip(candidate, action), null);
  }
  assert.equal(candidate.urls.length, 1);
  assert.equal(candidate.urls[0], "/api/local-player-review");
});

test("grounding uses world units and sitting adjustment cannot change standing scale or offset", () => {
  const restMinY = -0.4086564779281616;
  assert.ok(Math.abs(restMinY * candidate.scale + modelBodyOffset(candidate, PLAYER_ANIM.IDLE)) < 1e-10);
  assert.ok(Math.abs(0.8052492141723633 * candidate.scale - 2.7130698335531633) < 1e-10);
  assert.equal(modelBodyOffset(candidate, PLAYER_ANIM.WALK, 0.5), candidate.groundOffset);
  assert.equal(modelBodyOffset(candidate, PLAYER_ANIM.SIT, 0.5), candidate.groundOffset + 0.5);
});

test("switching from candidate idle to unsupported motion stops playback and can resume idle", () => {
  const effects = [], frames = [], requestedUrls = [];
  const scene = new THREE.Group();
  const bone = new THREE.Bone(); bone.name = "hips"; scene.add(bone);
  const clip = new THREE.AnimationClip("RepaSoftIdle", 1, [new THREE.NumberKeyframeTrack("hips.position[y]", [0, 1], [0, 1])]);
  const { usePandaModel } = loadSource("src/components/world/PandaModel.tsx", {
    react: { useRef: current => ({ current }), useMemo: fn => fn(), useCallback: fn => fn, useEffect: fn => effects.push(fn) },
    "@react-three/fiber": { useFrame: fn => frames.push(fn), useGraph: () => ({ nodes: {}, materials: {} }) },
    "@react-three/drei": { useGLTF: Object.assign(urls => { requestedUrls.push(urls); return [{ scene, animations: [clip] }]; }, { preload() {} }) },
    "@/components/world/ChatBubble": { ChatBubble: () => null },
  });
  const root = new THREE.Group();
  const model = usePandaModel({ current: root }, false, candidate);
  root.add(model.scene);
  effects.forEach(fn => fn());
  model.playAction(PLAYER_ANIM.IDLE);
  frames.forEach(fn => fn({}, 0.1));
  assert.equal(model.getPlaybackAction(), PLAYER_ANIM.IDLE);
  assert.ok(model.scene.getObjectByName("hips").position.y > 0);
  model.playAction(PLAYER_ANIM.SIT);
  assert.equal(model.getPlaybackAction(), null);
  assert.equal(model.scene.getObjectByName("hips").position.y, 0);
  model.playAction(PLAYER_ANIM.IDLE);
  assert.equal(model.getPlaybackAction(), PLAYER_ANIM.IDLE);
  assert.equal(scene.getObjectByName("hips").position.y, 0, "original scene stays unchanged");
  assert.equal(requestedUrls[0][0], "/api/local-player-review");
});

test("only the visiting player's Wave stays grounded through both crossfades without editing the loaded GLB", async () => {
  const { ACTIVE_PLAYER_MODEL, QUALITY_REVIEW_MODEL } = loadSource("src/domain/player/modelProfile.ts");
  const { STRIDE_V92_REPA_MODEL, STRIDE_V92_REMI_MODEL } = loadSource("src/lib/player/canonModelProfiles.ts");
  for (const profile of [QUALITY_REVIEW_MODEL, STRIDE_V92_REPA_MODEL, STRIDE_V92_REMI_MODEL])
    assert.equal(profile.waveRootOffset, undefined);
  const loaded = await loadPlayerRig(ACTIVE_PLAYER_MODEL.urls[0]);
  const wave = loaded.animations.find(clip => clip.name === "RepaWave");
  const rawRoot = wave.tracks.find(track => track.name === "root.position");
  const original = rawRoot.values.slice();
  const effects = [], frames = [];
  const { usePandaModel: runPandaModel } = loadSource("src/components/world/PandaModel.tsx", {
    three: THREE,
    react: { useRef: current => ({ current }), useMemo: fn => fn(), useEffect: fn => effects.push(fn) },
    "@react-three/fiber": { useFrame: fn => frames.push(fn), useGraph: () => ({ nodes: {}, materials: {} }) },
    "@react-three/drei": { useGLTF: Object.assign(urls => {
      assert.deepEqual([...urls], [...ACTIVE_PLAYER_MODEL.urls], "the default local and remote renderers share the visitor asset");
      return [loaded];
    }, { preload() {} }) },
    "@/components/world/ChatBubble": { ChatBubble: () => null },
  });
  const camera = new THREE.PerspectiveCamera();
  for (const remote of [false, true]) {
    const root = new THREE.Group();
    const model = runPandaModel({current: root}, remote);
    root.add(model.scene);
    effects.splice(0).forEach(fn => fn());
    const feet = weightedFeet(model.scene);
    const callbacks = frames.splice(0);
    const tick = () => callbacks.forEach(frame => frame({camera}, 0.02));
    model.playAction(PLAYER_ANIM.IDLE, 0);
    for (let frame = 0; frame < 10; frame++) tick();
    for (const action of [PLAYER_ANIM.WAVE, PLAYER_ANIM.IDLE]) {
      model.playAction(action, 0.2);
      for (let frame = 0; frame < 35; frame++) {
        tick();
        root.updateMatrixWorld(true);
        assert.ok(soleHeights(feet).every(y => Math.abs(y) < 0.001), `foot left ground during ${action} on frame ${frame}`);
      }
    }
  }
  assert.deepEqual(rawRoot.values, original, "the cached preview source keeps the authored root curve");
});

test("the classic visitor keeps its native actions and a grounded articulated gait and clears the shared bench", async () => {
  const { ACTIVE_PLAYER_MODEL, QUALITY_REVIEW_MODEL } = loadSource("src/domain/player/modelProfile.ts");
  const { STRIDE_V92_REPA_MODEL } = loadSource("src/lib/player/canonModelProfiles.ts");
  const url = ACTIVE_PLAYER_MODEL.urls[0];
  assert.equal(url.split("?")[0], "/models/player/visitor-classic.glb");
  const [visitor, source, repa] = await Promise.all([
    loadPlayerRig(url), loadPlayerRig(QUALITY_REVIEW_MODEL.urls[0]), loadPlayerRig(STRIDE_V92_REPA_MODEL.urls[0]),
  ]);
  const clips = new Map(visitor.animations.map(clip => [clip.name, clip]));
  assert.equal(clips.size, source.animations.length);
  for (const original of source.animations) {
    const clip = clips.get(original.name);
    assert.ok(clip, original.name);
    assert.equal(clip.duration, original.duration);
    const tracks = new Map(clip.tracks.map(track => [track.name, track]));
    assert.equal(tracks.size, original.tracks.length);
    for (const track of original.tracks) {
      const copy = tracks.get(track.name);
      assert.ok(copy, `${clip.name}: missing ${track.name}`);
      assert.deepEqual(copy.times, track.times);
      const visitorStride = /^Repa(Walk|Run)$/.test(clip.name) &&
        /^(?:hips\.(?:position|quaternion)|(?:(?:leg|shin|foot|arm|forearm)[LR]|tail0[123])\.quaternion)$/.test(track.name);
      const visitorRestingArm = /^Repa(Idle|SitDown|StandUp)$/.test(clip.name) &&
        /^(arm|forearm)[LR]\.quaternion$/.test(track.name);
      const visitorBrush = /^Repa(Idle|Jump)$/.test(clip.name) && /^tail0[123]\.quaternion$/.test(track.name);
      const visitorStance = clip.name !== "RepaSit" && /^leg[LR]\.position$/.test(track.name);
      if (track.name === "head.position") {
        const lift = visitor.scene.getObjectByName("head").position.y - source.scene.getObjectByName("head").position.y;
        for (let i=0; i<copy.values.length; i++)
          assert.ok(Math.abs(copy.values[i] - track.values[i] - (i%3 === 1 ? lift : 0)) < 1e-6);
      } else if (/^tail0[23]\.position$/.test(track.name)) {
        for (let i=0; i<copy.values.length;i++) assert.ok(Math.abs(copy.values[i]-0.76*track.values[i]) < 1e-6);
      } else if (/^(forearm|hand)[LR]\.position$/.test(track.name)) {
        for (let i=0; i<copy.values.length; i++) assert.ok(Math.abs(copy.values[i]-0.78*track.values[i])<1e-6);
      } else if (visitorStride || visitorRestingArm || visitorBrush || visitorStance) assert.notDeepEqual(copy.values, track.values, `${clip.name} uses visitor-specific ${track.name}`);
      else assert.deepEqual(copy.values, track.values);
    }
  }
  const walk = measureGait(visitor.scene, clips.get(ACTIVE_PLAYER_MODEL.clips[PLAYER_ANIM.WALK]), 41);
  assert.ok(walk.supportRange.every(y => Math.abs(y) < 0.001), "one foot stays planted");
  for (const [low, high] of [walk.leftRange, walk.rightRange])
    assert.ok(Math.abs(low) < 0.001 && high > 0.035, "both feet take a step");
  const strap = measureChestStrap(visitor.scene, clips.get(ACTIVE_PLAYER_MODEL.clips[PLAYER_ANIM.WALK]), 12);
  assert.equal(strap.visible, strap.samples, "all sampled chest strap points stay in front of the walking body");
  assert.ok(strap.frontSurfaceGap[1] < 0.043, "the webbing should follow the smaller chest");
  const seated = measureBench(visitor.scene, clips.get(ACTIVE_PLAYER_MODEL.clips[PLAYER_ANIM.SIT]), "visitor", 21);
  for (const foot of [seated.leftFootGapRange, seated.rightFootGapRange])
    assert.ok(foot.every(y => Math.abs(y) < 0.005), "both feet rest on the footstool");
  assert.ok(seated.rumpGapRange.every(y => Math.abs(y) < 0.008), "hips rest on the seat");
  assert.equal(seated.tailVertexSamplesInsideBoard, 0);
  const residentSeat = measureBench(repa.scene, repa.animations.find(clip => clip.name === "RepaSit"), "repa", 21);
  assert.ok(seated.xSpan[0] > residentSeat.xSpan[1], "seated visitor and Repa stay apart");
});

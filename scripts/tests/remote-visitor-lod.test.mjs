import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import * as THREE from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { loadSource } from "./helpers/load-source.mjs";
import { loadPlayerRig } from "./helpers/player-contacts.mjs";

test("visible classic visitors share LOD downloads while their skeleton, pose and satchel remain independent", async () => {
  const { ACTIVE_PLAYER_MODEL: profile } = loadSource("src/domain/player/modelProfile.ts");
  const lods = profile.remoteLods;
  const [base, medium, far] = await Promise.all([profile.urls[0], lods.medium, lods.far].map(loadPlayerRig));
  const meshOf = scene => scene.getObjectByName(lods.meshName);
  const requests = [];
  const downloads = new Map();
  class GLTFLoader {
    loadAsync(url) {
      requests.push(url);
      return new Promise((resolve, reject) => downloads.set(url, { resolve, reject }));
    }
  }
  let frame, scene;
  const { RemotePlayer } = loadSource("src/components/world/RemotePlayer.tsx", {
    three: THREE, "three-stdlib": { GLTFLoader },
    react: { useMemo: fn => fn(), useRef: current => ({ current }), useState: x => [x, () => {}], memo: x => x },
    "@react-three/fiber": { useFrame: callback => { frame = callback; } },
    "@react-three/drei": {},
    "./PandaModel": {
      usePandaModel() {
        scene = clone(base.scene);
        return { scene, nodes: { [lods.meshName]: meshOf(scene) }, profile, materials: {}, playAction() {} };
      },
      PandaBody() {}, PandaNameTag() {},
    },
  });
  function mountPeer() {
    const data = { x: 0, y: 0, z: 0, ry: 0, anim: "walk", nickname: "방문객" };
    const tree = RemotePlayer({ id: "peer", getPlayerData: () => data });
    const group = tree.props.ref.current = new THREE.Group();
    group.add(scene);
    const tag = tree.props.children.find(child => child.type === "group");
    tag.props.ref.current = new THREE.Group();
    const accessory = tree.props.children.find(child => child.props.meshRef);
    const satchel = accessory.props.meshRef.current = new THREE.Mesh(accessory.type(accessory.props).props.geometry);
    group.add(satchel);
    const world = new THREE.Scene();
    world.fog = new THREE.Fog("white", 52, 105);
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 200);
    const tick = frame;
    return { group, satchel, body: meshOf(scene), at(distance, facingAway = false) {
      camera.position.set(0, 0, distance);
      camera.rotation.y = facingAway ? Math.PI : 0;
      camera.updateMatrixWorld();
      tick({ camera, scene: world }, 1 / 60);
    } };
  }

  const first = mountPeer(), second = mountPeer();
  const near = first.body.geometry, fullBag = first.satchel.geometry;
  const skeleton = first.body.skeleton, material = first.body.material;
  const mixer = new THREE.AnimationMixer(first.group);
  const action = mixer.clipAction(base.animations.find(clip => clip.name === "RepaWalk")).play();
  mixer.update(0.27);
  const tail = skeleton.bones.find(bone => bone.name === "tail03");
  const pose = tail.quaternion.clone();

  first.at(140);
  assert.equal(first.group.visible, false);
  first.at(56, true);
  assert.equal(first.group.visible, false);
  assert.deepEqual(requests, []);
  first.at(56);
  second.at(56);
  assert.deepEqual(requests, [lods.far]);
  assert.equal(first.body.geometry, near, "base body remains drawable during download");
  assert.equal(first.satchel.visible, false);
  downloads.get(lods.far).resolve(far);
  await setImmediate();
  first.at(50);
  second.at(56);
  assert.equal(first.body.geometry, meshOf(far.scene).geometry);
  assert.equal(first.body.geometry, second.body.geometry);
  assert.notEqual(first.body.skeleton, second.body.skeleton);

  first.at(47);
  assert.deepEqual(requests, [lods.far, lods.medium]);
  assert.equal(first.satchel.visible, true);
  const compactBag = first.satchel.geometry;
  assert.ok(compactBag.attributes.position.count < fullBag.attributes.position.count / 3);
  first.at(24);
  downloads.get(lods.medium).resolve(medium);
  await setImmediate();
  first.at(28);
  assert.equal(first.body.geometry, near, "completion of a stale request cannot switch a nearby body");
  assert.equal(first.satchel.geometry, fullBag);
  first.at(31);
  first.at(28);
  assert.equal(first.body.geometry, meshOf(medium.scene).geometry);
  assert.equal(first.satchel.geometry, compactBag);
  assert.equal(second.body.geometry, meshOf(far.scene).geometry);
  assert.equal(second.satchel.visible, false);
  assert.equal(base.scene.getObjectByName(lods.meshName).geometry, near);
  assert.equal(first.body.skeleton, skeleton);
  assert.equal(first.body.material, material);
  assert.ok(tail.quaternion.equals(pose));
  assert.equal(action.time, 0.27);
});

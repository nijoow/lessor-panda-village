import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { readGlb, encodeGlb } from '../lib/glb.mjs';
import { loadSource } from './helpers/load-source.mjs';

// Check the active local asset, or an explicit candidate before it is adopted.
const file = new URL(process.env.REPA_QUALITY_TEST_ASSET ?? '../../public/models/player/repa-quality.glb', import.meta.url);
const source = new URL('../../.local-review/neutral-v2-tail-color-finish.glb', import.meta.url);
const { QUALITY_REVIEW_MODEL: profile, CURRENT_PLAYER_MODEL: current, resolveModelClip } = loadSource('src/domain/player/modelProfile.ts');
const { PLAYER_ANIM } = loadSource('src/constants/playerAnimations.ts');
const gaits = JSON.parse(readFileSync(new URL('../../src/constants/playerLocomotion.json', import.meta.url)));
const skip = !existsSync(file);
if (process.env.REPA_QUALITY_TEST_ASSET) assert.ok(!skip, `Requested candidate is missing: ${file}`);

async function loadModel() {
  const { json: original, bin } = readGlb(file);
  const json = structuredClone(original);
  delete json.images; delete json.textures; delete json.materials;
  for (const mesh of json.meshes) for (const p of mesh.primitives) delete p.material;
  const bytes = encodeGlb({ json, bin });
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
  let mesh;
  gltf.scene.traverse(o => { if (o.isSkinnedMesh) mesh = o; });
  const mixer = new THREE.AnimationMixer(gltf.scene);
  const sample = (clip, time) => {
    mixer.stopAllAction();
    const action = mixer.clipAction(clip).reset().setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true; action.play();
    mixer.setTime(time); gltf.scene.updateMatrixWorld(true); mesh.skeleton.update();
  };
  return { gltf, mesh, mixer, sample };
}

test('quality review maps the complete action set and leaves the production model unchanged', () => {
  for (const action of Object.values(PLAYER_ANIM)) assert.ok(resolveModelClip(profile, action));
  assert.equal(profile.airborneClip, 'RepaJump');
  assert.equal(profile.transitions.sit, 'RepaSitDown');
  assert.equal(profile.transitions.stand, 'RepaStandUp');
  assert.equal(profile.scale, 1); assert.equal(profile.groundOffset, 0);
  assert.equal(profile.timescales[PLAYER_ANIM.RUN], 1);
  assert.equal(current.renderer, 'legacy'); assert.equal(current.urls[0], '/models/player/base.glb');
});

test('the distributed quality asset retains its authored topology and native rig', () => {
  const { json, glb } = readGlb(file);
  assert.equal(json.skins[0].joints.length, 19);
  assert.equal(json.animations.length, 9);
  const primitives = json.meshes.flatMap(mesh => mesh.primitives);
  const triangles = primitives.reduce((total, primitive) => total + json.accessors[primitive.indices].count / 3, 0);
  assert.equal(triangles, 15574);
  assert.ok(glb.length < 10_000_000);
});

test('the local sculpt reference matches the approved source', { skip: !existsSync(source) }, () => {
  assert.equal(createHash('sha256').update(readFileSync(source)).digest('hex'), 'f7c2bac53b5bd096834f62429bda0e30d8b18e8771cdce84e7547fbf4d41801f');
});

test('every exported quality action remains finite and above the ground', { skip }, async t => {
  const { gltf, mesh, sample } = await loadModel();
  const pos = mesh.geometry.attributes.position, weights = mesh.geometry.attributes.skinWeight;
  for (let i = 0; i < weights.count; i++) {
    const sum = [0, 1, 2, 3].reduce((n, c) => n + weights.getComponent(i, c), 0);
    assert.ok(Math.abs(sum - 1) < 1e-5);
  }
  const point = new THREE.Vector3();
  let minimum = Infinity, maximumSpan = 0;
  for (const clip of gltf.animations) {
    let min = Infinity;
    const locomotion = ['RepaWalk', 'RepaRun'].includes(clip.name);
    const samples = locomotion ? 100 : 40;
    for (let frame = 0; frame <= samples; frame++) {
      sample(clip, clip.duration * frame / samples);
      let left = Infinity, right = -Infinity;
      for (let i = 0; i < pos.count; i += locomotion ? 1 : 4) {
        mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
        assert.ok([point.x, point.y, point.z].every(Number.isFinite), clip.name);
        min = Math.min(min, point.y); left = Math.min(left, point.x); right = Math.max(right, point.x);
      }
      maximumSpan = Math.max(maximumSpan, right - left);
    }
    t.diagnostic(`${clip.name}: minimum ground height ${min.toFixed(4)}`);
    if (locomotion) assert.ok(min > -.002, `${clip.name} calf/sole penetrates the ground: ${min}`);
    minimum = Math.min(minimum, min);
  }
  assert.ok(minimum > -.035, `ground penetration ${minimum}`);
  assert.ok(maximumSpan < 4.5, `unbounded skin span ${maximumSpan}`);
});

test('quality walk/run contact stays planted at its authored world speed', { skip }, async t => {
  const { gltf, mesh, sample } = await loadModel();
  const pos = mesh.geometry.attributes.position, weights = mesh.geometry.attributes.skinWeight, joints = mesh.geometry.attributes.skinIndex;
  const feet = ['L', 'R'].map(side => Array.from({ length: pos.count }, (_, i) => i).filter(i => pos.getY(i) < .055 && [0, 1, 2, 3].some(c => weights.getComponent(i, c) > .7 && mesh.skeleton.bones[joints.getComponent(i, c)].name === 'foot' + side)));
  assert.ok(feet.every(ids => ids.length > 10));
  const point = new THREE.Vector3();
  for (const { clip: name, speed, stance } of Object.values(gaits)) {
    const clip = gltf.animations.find(c => c.name === name);
    let error = 0, slip = 0;
    const intervals = new Map();
    for (let frame = 0; frame < 160; frame++) {
      const phase = frame / 160;
      sample(clip, phase * clip.duration);
      for (let side = 0; side < 2; side++) {
        const local = (phase + side * .5) % 1;
        if (local > stance - .025 || local < .025) continue;
        let low = Infinity, z = 0;
        for (const index of feet[side]) {
          mesh.getVertexPosition(index, point).applyMatrix4(mesh.matrixWorld);
          low = Math.min(low, point.y); z += point.z;
        }
        error = Math.max(error, Math.abs(low));
        z = z / feet[side].length + speed * phase * clip.duration;
        const key = side + ':' + Math.floor(phase + side * .5);
        const range = intervals.get(key) ?? [z, z];
        range[0] = Math.min(range[0], z); range[1] = Math.max(range[1], z);
        intervals.set(key, range);
        slip = Math.max(slip, range[1] - range[0]);
      }
    }
    t.diagnostic(`${name}: sole error ${error.toFixed(4)}, stance slip ${slip.toFixed(4)} world units`);
    assert.ok(error < .003, `${name} sole error ${error}`);
    assert.ok(slip < .005, `${name} stance slip ${slip}`);
  }
});

test('loop endpoints and seated transitions do not snap the exported mesh', { skip }, async t => {
  const { gltf, mesh, sample } = await loadModel();
  const point = new THREE.Vector3(), positions = mesh.geometry.attributes.position;
  const frame = (name, end) => {
    const clip = gltf.animations.find(c => c.name === name);
    sample(clip, end ? clip.duration : 0);
    return Array.from({ length: Math.ceil(positions.count / 5) }, (_, k) => mesh.getVertexPosition(Math.min(k * 5, positions.count - 1), point).toArray());
  };
  const pairs = ['RepaIdle', 'RepaWalk', 'RepaRun', 'RepaSit', 'RepaDance', 'RepaWave'].map(name => [name, true, name, false]);
  pairs.push(['RepaSitDown', true, 'RepaSit', false], ['RepaStandUp', true, 'RepaIdle', false]);
  for (const [a, endA, b, endB] of pairs) {
    const aa = frame(a, endA), bb = frame(b, endB);
    const max = Math.max(...aa.map((p, i) => Math.hypot(...p.map((v, c) => v - bb[i][c]))));
    t.diagnostic(`${a} -> ${b}: maximum vertex step ${max.toFixed(4)}`);
    assert.ok(max < .05, `${a} -> ${b} jumps ${max}`);
  }
});

test('runtime seat transitions finish, can be interrupted, and airborne playback returns to locomotion', { skip }, async () => {
  const { gltf } = await loadModel();
  const effects = [], frames = [];
  const { usePandaModel } = loadSource('src/components/world/PandaModel.tsx', {
    react: { useRef: current => ({ current }), useMemo: fn => fn(), useCallback: fn => fn, useEffect: fn => effects.push(fn) },
    '@react-three/fiber': { useFrame: fn => frames.push(fn), useGraph: () => ({ nodes: {}, materials: {} }) },
    '@react-three/drei': { useGLTF: Object.assign(() => [gltf], { preload() {} }) },
    '@/components/world/ChatBubble': { ChatBubble: () => null },
  });
  const root = new THREE.Group();
  const model = usePandaModel({ current: root }, false, profile);
  root.add(model.scene);
  const cleanup = effects.map(fn => fn());
  const tick = n => { for (let i = 0; i < n; i++) frames.forEach(fn => fn({}, 1 / 60)); };
  const hip = model.scene.getObjectByName('hips');
  model.playAction(PLAYER_ANIM.IDLE); tick(30);
  const standing = hip.position.y;
  model.playAction(PLAYER_ANIM.SIT); tick(90);
  assert.equal(model.getPlaybackAction(), PLAYER_ANIM.SIT);
  assert.ok(Math.abs(hip.position.y - standing) > .02);
  model.playAction(PLAYER_ANIM.IDLE); tick(90);
  assert.ok(Math.abs(hip.position.y - standing) < .02);
  model.playAction(PLAYER_ANIM.SIT); tick(10);
  model.playAction(PLAYER_ANIM.WALK); tick(90);
  assert.equal(model.getPlaybackAction(), PLAYER_ANIM.WALK);
  model.playAction(PLAYER_ANIM.WALK, .1, 1, true); tick(20);
  model.playAction(PLAYER_ANIM.WALK, .1, 1, false); tick(30);
  assert.equal(model.getPlaybackAction(), PLAYER_ANIM.WALK);
  cleanup.forEach(fn => fn?.());
});

test('seated pose improves the existing bench overlap at both seats', { skip }, async t => {
  const { gltf, mesh, sample } = await loadModel();
  const clip = gltf.animations.find(c => c.name === 'RepaSit');
  const point = new THREE.Vector3();
  for (const offset of [-.55, .55]) {
    let worstSeat = 0, worstBack = 0;
    for (const phase of [0, .25, .5, .75]) {
      sample(clip, clip.duration * phase);
      let seat = 0, back = 0;
      for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
        mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
        const x = point.x + offset, yy = point.y - .9, zz = point.z + .35;
        const localZ = Math.sin(.2) * yy + Math.cos(.2) * zz;
        const localY = Math.cos(.2) * yy - Math.sin(.2) * zz;
        if (Math.abs(x) < 1.09 && Math.abs(point.z) < .39 && point.y > .405 && point.y < .495) seat++;
        if (Math.abs(x) < 1.09 && Math.abs(localY) < .39 && Math.abs(localZ) < .045) back++;
      }
      worstSeat = Math.max(worstSeat, seat); worstBack = Math.max(worstBack, back);
    }
    t.diagnostic(`seat ${offset}: at most ${worstSeat} seat / ${worstBack} backrest vertices inside proxy volumes; not a continuous collision proof`);
    assert.ok(worstSeat < 182 && worstBack < 133, 'sampled seated overlap regressed from the earlier candidate');
  }
});

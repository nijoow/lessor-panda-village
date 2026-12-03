import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { readGlb, encodeGlb } from '../lib/glb.mjs';
import { loadSource } from './helpers/load-source.mjs';
const { MOTION_REVIEW_MODEL: motion, NEUTRAL_REVIEW_MODEL: original, CURRENT_PLAYER_MODEL: current, resolveModelClip } = loadSource('src/domain/player/modelProfile.ts');
const { PLAYER_ANIM } = loadSource('src/constants/playerAnimations.ts');
const file = new URL('../../.local-review/neutral-v2-motion.glb', import.meta.url);

test('native candidate maps walk/sit without borrowing legacy clip speed or changing defaults', () => {
  assert.equal(resolveModelClip(motion, PLAYER_ANIM.WALK), 'RepaWalk');
  assert.equal(resolveModelClip(motion, PLAYER_ANIM.SIT), 'RepaSit');
  assert.equal(motion.timescales[PLAYER_ANIM.WALK], 1);
  assert.equal(resolveModelClip(original, PLAYER_ANIM.WALK), null);
  assert.equal(current.renderer, 'legacy');
  for (const action of [PLAYER_ANIM.RUN, PLAYER_ANIM.WAVE, PLAYER_ANIM.DANCE]) assert.equal(resolveModelClip(motion, action), null);
});

async function loadMotion() {
  const doc = readGlb(file);
  // Exercise actual exported skeleton, weights and clips without needing browser image decoding.
  const json = structuredClone(doc.json);
  delete json.images; delete json.textures; delete json.materials;
  for (const mesh of json.meshes) for (const p of mesh.primitives) delete p.material;
  const bytes = encodeGlb({ json, bin: doc.bin });
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
  gltf.scene.scale.setScalar(motion.scale); gltf.scene.position.y = motion.groundOffset;
  const mesh = gltf.scene.getObjectByName('RepaNeutralBody');
  const mixer = new THREE.AnimationMixer(gltf.scene);
  return { gltf, mesh, mixer };
}

test('exported native walk remains grounded between keyframes and supports idle/walk/sit crossfades', { skip: !existsSync(file) }, async (t) => {
  const { gltf, mesh, mixer } = await loadMotion();
  assert.equal(mesh.skeleton.bones.length, 15);
  const walk = gltf.animations.find(c => c.name === 'RepaWalk');
  assert.ok(walk && gltf.animations.some(c => c.name === 'RepaSit') && gltf.animations.some(c => c.name === 'RepaSoftIdle'));
  const action = mixer.clipAction(walk).play();
  const pos = mesh.geometry.attributes.position, joints = mesh.geometry.attributes.skinIndex, weights = mesh.geometry.attributes.skinWeight;
  const indices = ['L', 'R'].map(side => Array.from({length: pos.count}, (_, i) => i).filter(i => pos.getY(i) < -.34 && [0,1,2,3].some(c => weights.getComponent(i,c) > .5 && ['leg'+side,'foot'+side].includes(mesh.skeleton.bones[joints.getComponent(i,c)].name))));
  assert.ok(indices.every(a => a.length > 30));
  let error = 0;
  const point = new THREE.Vector3();
  for (let i = 0; i < 120; i++) {
    const phase = i / 120, side = phase < .5 ? 0 : 1;
    mixer.setTime(phase * walk.duration); gltf.scene.updateMatrixWorld(true); mesh.skeleton.update();
    let low = Infinity;
    for (const index of indices[side]) { point.fromBufferAttribute(pos,index); mesh.applyBoneTransform(index,point).applyMatrix4(mesh.matrixWorld); low = Math.min(low,point.y); }
    error = Math.max(error,Math.abs(low));
  }
  t.diagnostic(`Walk stance sole max error: ${error.toFixed(6)} world units (120 subframe samples)`);
  assert.ok(error < .03, `stance sole max grounding error ${error} world units`);
  const sit = mixer.clipAction(gltf.animations.find(c => c.name === 'RepaSit'));
  action.fadeOut(.35); sit.reset().fadeIn(.35).play();
  for(let i=0;i<30;i++) mixer.update(1/60);
  assert.equal(sit.getEffectiveWeight(),1); assert.equal(action.getEffectiveWeight(),0);
  const idle = mixer.clipAction(gltf.animations.find(c => c.name === 'RepaSoftIdle'));
  sit.fadeOut(.25); idle.reset().fadeIn(.25).play();
  for(let i=0;i<30;i++) mixer.update(1/60);
  assert.equal(idle.getEffectiveWeight(),1); assert.equal(sit.getEffectiveWeight(),0);
  mixer.stopAllAction(); mixer.uncacheRoot(gltf.scene);
});

test('local prop derivatives keep bounded geometry, normals and explicit PBR materials', { skip: !existsSync(new URL('../../.local-review/manifest.json',import.meta.url)) }, () => {
  const manifest = JSON.parse(readFileSync(new URL('../../.local-review/manifest.json',import.meta.url)));
  for(const name of ['mailbox','shelter','plant']) {
    const {json} = readGlb(new URL(`../../.local-review/${name}-review.glb`,import.meta.url));
    const triangles = json.meshes.flatMap(m=>m.primitives).reduce((n,p)=>n+json.accessors[p.indices].count/3,0);
    assert.equal(triangles,manifest[name].afterTris); assert.ok(triangles <= 24000);
    assert.ok(triangles < manifest[name].beforeTris*.1);
    for(const p of json.meshes.flatMap(m=>m.primitives)) { assert.ok(Number.isInteger(p.attributes.NORMAL)); assert.ok(json.materials[p.material]); }
  }
  assert.ok(manifest.shelter.removedFloorTris>0);
});


test('review API rejects production and unknown asset names before reading files', async () => {
  for (const [mode, asset] of [['production','motion'],['production','original'],['production','quality'],['production','repa-master'],['production','remi'],['production','remi-source'],['production','remi-master'],['production','silhouette-repa'],['production','silhouette-remi'],['production','silhouette-repa-before'],['production','silhouette-remi-before'],['development','../.env.local'],['development','toString']]) {
    let reads = 0;
    const { GET } = loadSource('src/app/api/local-player-review/route.ts', { 'node:fs/promises': { readFile: async () => { reads++; return Buffer.from('glb'); } } }, { process: { env: { NODE_ENV: mode }, cwd: () => '/test' }, URL, Response });
    const response = await GET(new Request(`http://localhost/api/local-player-review?asset=${encodeURIComponent(asset)}`));
    assert.equal(response.status,404); assert.equal(reads,0);
  }
});


test('night readability materials are per-instance and never change the imported source or another peer', () => {
  const source = new THREE.MeshStandardMaterial({ color: 'orange' });
  const a = new THREE.Group(), b = new THREE.Group();
  const ma = new THREE.Mesh(new THREE.BoxGeometry(),source), mb = new THREE.Mesh(new THREE.BoxGeometry(),source); a.add(ma); b.add(mb);
  const effects = [];
  const { ReviewCandidateBody } = loadSource('src/components/world/ReviewCandidateBody.tsx', { three: THREE, react: { useMemo: fn => fn(), useEffect: fn => effects.push(fn) } });
  ReviewCandidateBody({ scene:a, profile:motion, action:PLAYER_ANIM.IDLE, sittingAdjustment:0, nightFill:true });
  ReviewCandidateBody({ scene:b, profile:motion, action:PLAYER_ANIM.IDLE, sittingAdjustment:0, nightFill:false });
  const cleanup = effects.map(fn => fn());
  assert.notEqual(ma.material,source); assert.notEqual(mb.material,source); assert.notEqual(ma.material,mb.material);
  assert.equal(ma.material.emissiveIntensity,.08); assert.equal(mb.material.emissiveIntensity,0);
  assert.equal(source.emissive.getHex(),0); assert.equal(source.emissiveIntensity,1);
  cleanup.forEach(fn => fn?.()); assert.equal(ma.material,source); assert.equal(mb.material,source);
});


test('motion derivative preserves the complete original binary prefix and original idle exactly', { skip: !existsSync(file) }, () => {
  const source = readGlb(new URL('../../.local-review/neutral-v2.glb',import.meta.url));
  const derivative = readGlb(file);
  assert.deepEqual(derivative.bin.subarray(0,source.json.buffers[0].byteLength),source.bin.subarray(0,source.json.buffers[0].byteLength));
  assert.deepEqual(derivative.json.nodes,source.json.nodes);
  assert.deepEqual(derivative.json.skins,source.json.skins);
  assert.deepEqual(derivative.json.meshes,source.json.meshes);
  assert.deepEqual(derivative.json.animations[0],source.json.animations[0]);
});

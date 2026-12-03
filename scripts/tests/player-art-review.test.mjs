import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { readGlb, encodeGlb } from '../lib/glb.mjs';
import { loadSource } from './helpers/load-source.mjs';
const { ART_REVIEW_MODEL: motion, NEUTRAL_REVIEW_MODEL: original, CURRENT_PLAYER_MODEL: current, resolveModelClip } = loadSource('src/domain/player/modelProfile.ts');
const { PLAYER_ANIM } = loadSource('src/constants/playerAnimations.ts');
const file = new URL('../../.local-review/neutral-v3-art.glb', import.meta.url);

test('art candidate maps walk/sit without borrowing legacy clip speed or changing defaults', () => {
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


test('art derivative keeps topology, face positions, UVs, normals and skin weights; tail rest joints shrink together', {skip: !existsSync(file)}, () => {
 const a=readGlb(new URL('../../.local-review/neutral-v2.glb',import.meta.url)), b=readGlb(file);
 const primitive=a.json.meshes[0].primitives[0], next=b.json.meshes[0].primitives[0];
 function bytes(doc,index) { const ac=doc.json.accessors[index],v=doc.json.bufferViews[ac.bufferView]; return doc.bin.subarray(v.byteOffset+(ac.byteOffset??0),v.byteOffset+(ac.byteOffset??0)+ac.count*({SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[ac.type])*({5121:1,5123:2,5125:4,5126:4}[ac.componentType])); }
 for (const attr of ['NORMAL','TEXCOORD_0','JOINTS_0','WEIGHTS_0']) assert.deepEqual(bytes(a,primitive.attributes[attr]),bytes(b,next.attributes[attr]));
 assert.deepEqual(bytes(a,primitive.indices),bytes(b,next.indices));
 const pa=bytes(a,primitive.attributes.POSITION),pb=bytes(b,next.attributes.POSITION),w=bytes(a,primitive.attributes.WEIGHTS_0),j=bytes(a,primitive.attributes.JOINTS_0);
 const names=a.json.skins[0].joints.map(i=>a.json.nodes[i].name);let changed=0,protectedCount=0;
 for(let i=0;i<pa.length/12;i++) {let tail=0,sum=0;for(let c=0;c<4;c++){const weight=w.readFloatLE(i*16+c*4),joint=j.readUInt8(i*4+c);assert.ok(joint<15);assert.ok(Number.isFinite(weight)&&weight>=0);sum+=weight;if(names[joint].startsWith('tail.'))tail+=weight;}assert.ok(Math.abs(sum-1)<.0001);if(tail===0){assert.deepEqual(pa.subarray(i*12,i*12+12),pb.subarray(i*12,i*12+12));protectedCount++;}else if(!pa.subarray(i*12,i*12+12).equals(pb.subarray(i*12,i*12+12)))changed++;}
 assert.ok(protectedCount>9000);assert.ok(changed>1600);
 for(const name of ['tail.02','tail.03']) {const x=a.json.nodes.find(n=>n.name===name),y=b.json.nodes.find(n=>n.name===name);assert.ok(Math.abs(Math.hypot(...y.translation)/Math.hypot(...x.translation)-.68)<.00001);}
 assert.ok(b.glb.length<=a.glb.length*1.02);
});

test('art native transitions produce finite bounded skinned geometry through walk/sit/stand', {skip: !existsSync(file)}, async(t)=>{
 const {gltf,mesh,mixer}=await loadMotion();const pos=mesh.geometry.attributes.position;
 const p=new THREE.Vector3();let minY=Infinity,maxSpan=0;
 let last;
 for(const name of ['RepaSoftIdle','RepaWalk','RepaSit','RepaWalk','RepaSoftIdle']){
  const action=mixer.clipAction(gltf.animations.find(c=>c.name===name));last?.fadeOut(.35);action.reset().fadeIn(.35).play();
  for(let f=0;f<30;f++){
   mixer.update(1/60);gltf.scene.updateMatrixWorld(true);mesh.skeleton.update();const bounds=new THREE.Box3();
   for(let i=0;i<pos.count;i++){p.fromBufferAttribute(pos,i);mesh.applyBoneTransform(i,p).applyMatrix4(mesh.matrixWorld);assert.ok([p.x,p.y,p.z].every(Number.isFinite));bounds.expandByPoint(p);}
   minY=Math.min(minY,bounds.min.y);maxSpan=Math.max(maxSpan,bounds.max.x-bounds.min.x,bounds.max.z-bounds.min.z);
  }last=action;
 }
 t.diagnostic(`150 transition frames: min y ${minY.toFixed(4)}, max horizontal span ${maxSpan.toFixed(4)} world units`);
 assert.ok(minY>-.05);assert.ok(maxSpan<4.5);mixer.stopAllAction();mixer.uncacheRoot(gltf.scene);
});

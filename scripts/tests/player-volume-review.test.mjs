import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { readGlb, encodeGlb } from '../lib/glb.mjs';
import { loadSource } from './helpers/load-source.mjs';
const file = new URL('../../.local-review/repa-v6-motion.glb', import.meta.url);
async function loadCandidate() {
  const doc = readGlb(file), json = structuredClone(doc.json);
  delete json.images; delete json.textures; delete json.materials;
  for (const mesh of json.meshes) for (const p of mesh.primitives) delete p.material;
  const bytes = encodeGlb({ json, bin: doc.bin });
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
  let mesh; gltf.scene.traverse(o => { if(o.isSkinnedMesh) mesh=o; });
  return { gltf, mesh, mixer: new THREE.AnimationMixer(gltf.scene) };
}
test('volume candidate exports its own complete rig and finite normalized skinning', { skip: !existsSync(file) }, async t => {
  const { gltf, mesh, mixer } = await loadCandidate();
  assert.equal(mesh.skeleton.bones.length,20);
  assert.deepEqual(gltf.animations.map(a=>a.name).sort(),['RepaV6Idle','RepaV6ReviewSequence','RepaV6SitDown','RepaV6SitHold','RepaV6StandUp','RepaV6Walk'].sort());
  const weights=mesh.geometry.attributes.skinWeight,joints=mesh.geometry.attributes.skinIndex;
  for(let i=0;i<weights.count;i++) {let sum=0;for(let c=0;c<4;c++){const w=weights.getComponent(i,c);assert.ok(Number.isFinite(w)&&w>=0);assert.ok(joints.getComponent(i,c)<20);sum+=w;}assert.ok(Math.abs(sum-1)<.0001);}
  const clip=gltf.animations.find(a=>a.name==='RepaV6ReviewSequence');mixer.clipAction(clip).setLoop(THREE.LoopOnce,1).play();
  const pos=mesh.geometry.attributes.position,p=new THREE.Vector3();let minY=Infinity,maxSpan=0;
  for(let frame=0;frame<89;frame++) {
    mixer.setTime(frame/10);gltf.scene.updateMatrixWorld(true);mesh.skeleton.update();const box=new THREE.Box3();
    for(let i=0;i<pos.count;i++){p.fromBufferAttribute(pos,i);mesh.applyBoneTransform(i,p).applyMatrix4(mesh.matrixWorld);assert.ok([p.x,p.y,p.z].every(Number.isFinite));box.expandByPoint(p);}
    minY=Math.min(minY,box.min.y);maxSpan=Math.max(maxSpan,box.max.x-box.min.x,box.max.z-box.min.z);
  }
  t.diagnostic(`89 actual GLB sequence samples: min ground Y ${minY.toFixed(6)}, max horizontal span ${maxSpan.toFixed(4)}`);
  assert.ok(minY>-.01);assert.ok(maxSpan<3.5);
  mixer.stopAllAction();mixer.uncacheRoot(gltf.scene);
});
test('authored approach follows an existing clear village corridor before the intentional seat transition', { skip: !existsSync(file) }, async t => {
  const { gltf, mesh, mixer }=await loadCandidate();
  const { BENCHES }=loadSource('src/constants/world/index.ts');
  const { checkCollision }=loadSource('src/utils/collision.ts');
  const bench=BENCHES[0];gltf.scene.position.set(bench.x,0,bench.z);gltf.scene.rotation.y=bench.rotation;
  const clip=gltf.animations.find(a=>a.name==='RepaV6ReviewSequence');mixer.clipAction(clip).play();
  const root=mesh.skeleton.bones.find(b=>b.name==='root');assert.ok(root);const p=new THREE.Vector3();
  for(let i=0;i<=123;i++){mixer.setTime(i/30);gltf.scene.updateMatrixWorld(true);root.getWorldPosition(p);assert.equal(checkCollision(p.x,p.z,0,()=>false),false,`blocked approach at ${i/30}s: ${p.x},${p.z}`);}
  t.diagnostic('124 root-path samples clear against existing village collision shapes; full body collision and controller integration remain separate.');
  mixer.stopAllAction();mixer.uncacheRoot(gltf.scene);
});

test('authored sequence keeps skin position continuous across action boundaries', { skip: !existsSync(file) }, async t => {
  const { gltf, mesh, mixer }=await loadCandidate();const clip=gltf.animations.find(a=>a.name==='RepaV6ReviewSequence');mixer.clipAction(clip).play();const pos=mesh.geometry.attributes.position,p=new THREE.Vector3();let maximum=0;
  function sample(time) {mixer.setTime(time);gltf.scene.updateMatrixWorld(true);mesh.skeleton.update();const out=[];for(let i=0;i<pos.count;i+=7){p.fromBufferAttribute(pos,i);mesh.applyBoneTransform(i,p).applyMatrix4(mesh.matrixWorld);out.push(p.clone());}return out;}
  for(const boundary of [.5,.8,2.6,2.9,3.9,4.1,5.5,6.7,7.9]) {const a=sample(boundary-1/600),b=sample(boundary+1/600);let jump=0;for(let i=0;i<a.length;i++)jump=Math.max(jump,a[i].distanceTo(b[i]));maximum=Math.max(maximum,jump);assert.ok(jump<.04,`skin discontinuity near ${boundary}s: ${jump}`);}
  t.diagnostic(`9 action boundaries, every 7th vertex: max movement across 1/300s ${maximum.toFixed(6)} units. This checks continuity, not naturalness.`);mixer.stopAllAction();mixer.uncacheRoot(gltf.scene);
});

test('walk support feet stay planted while root motion advances at the authored speed', { skip: !existsSync(file) }, async t => {
  const { gltf, mesh, mixer }=await loadCandidate();const clip=gltf.animations.find(a=>a.name==='RepaV6ReviewSequence');mixer.clipAction(clip).play();
  const pos=mesh.geometry.attributes.position,joints=mesh.geometry.attributes.skinIndex,weights=mesh.geometry.attributes.skinWeight;
  const p=new THREE.Vector3();let maxSlip=0,maxGroundError=0;
  for(const [side,start] of [['L',.8],['R',1.1]]) {
    const bone=mesh.skeleton.bones.findIndex(b=>b.name.replaceAll('.','')===`foot${side}`);assert.ok(bone>=0);
    const ids=Array.from({length:pos.count},(_,i)=>i).filter(i=>pos.getY(i)<.13&&[0,1,2,3].some(c=>joints.getComponent(i,c)===bone&&weights.getComponent(i,c)>.99));assert.ok(ids.length>10);
    let baseline;
    for(let k=0;k<30;k++) {
      mixer.setTime(start+.005+k*.29/29);gltf.scene.updateMatrixWorld(true);mesh.skeleton.update();let low=Infinity;const points=[];
      for(const i of ids){p.fromBufferAttribute(pos,i);mesh.applyBoneTransform(i,p).applyMatrix4(mesh.matrixWorld);points.push(p.clone());low=Math.min(low,p.y);}
      maxGroundError=Math.max(maxGroundError,Math.abs(low));if(!baseline)baseline=points;else for(let i=0;i<points.length;i++)maxSlip=Math.max(maxSlip,Math.hypot(points[i].x-baseline[i].x,points[i].z-baseline[i].z));
    }
  }
  t.diagnostic(`60 stance samples: horizontal slip ${maxSlip.toFixed(6)}, sole error ${maxGroundError.toFixed(6)} units; authored 1.4 units/s only.`);
  assert.ok(maxSlip<.015);assert.ok(maxGroundError<.01);mixer.stopAllAction();mixer.uncacheRoot(gltf.scene);
});

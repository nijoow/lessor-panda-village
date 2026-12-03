import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { readGlb, encodeGlb } from '../lib/glb.mjs';
import { loadSource } from './helpers/load-source.mjs';
const file = new URL('../../.local-review/repa-v7j-review.glb', import.meta.url);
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
  for(let frame=0;frame<104;frame++) {
    mixer.setTime(frame/10);gltf.scene.updateMatrixWorld(true);mesh.skeleton.update();const box=new THREE.Box3();
    for(let i=0;i<pos.count;i++){mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld);assert.ok([p.x,p.y,p.z].every(Number.isFinite));box.expandByPoint(p);}
    minY=Math.min(minY,box.min.y);maxSpan=Math.max(maxSpan,box.max.x-box.min.x,box.max.z-box.min.z);
  }
  t.diagnostic(`104 actual GLB sequence samples: min ground Y ${minY.toFixed(6)}, max horizontal span ${maxSpan.toFixed(4)}`);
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
  function sample(time) {mixer.setTime(time);gltf.scene.updateMatrixWorld(true);mesh.skeleton.update();const out=[];for(let i=0;i<pos.count;i+=7){mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld);out.push(p.clone());}return out;}
  for(const boundary of [.5,.8,2.6,2.9,3.9,4.1,4.55,4.9,5.05,5.55,5.88,6.1,7.3,7.55,7.95,8.16,8.6,9.3,9.3]) {const a=sample(boundary-1/600),b=sample(boundary+1/600);let jump=0;for(let i=0;i<a.length;i++)jump=Math.max(jump,a[i].distanceTo(b[i]));maximum=Math.max(maximum,jump);assert.ok(jump<.04,`skin discontinuity near ${boundary}s: ${jump}`);}
  t.diagnostic(`19 action/phase boundaries, every 7th vertex: max movement across 1/300s ${maximum.toFixed(6)} units. This checks continuity, not naturalness.`);mixer.stopAllAction();mixer.uncacheRoot(gltf.scene);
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
      for(const i of ids){mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld);points.push(p.clone());low=Math.min(low,p.y);}
      maxGroundError=Math.max(maxGroundError,Math.abs(low));if(!baseline)baseline=points;else for(let i=0;i<points.length;i++)maxSlip=Math.max(maxSlip,Math.hypot(points[i].x-baseline[i].x,points[i].z-baseline[i].z));
    }
  }
  t.diagnostic(`60 stance samples: horizontal slip ${maxSlip.toFixed(6)}, sole error ${maxGroundError.toFixed(6)} units; authored 1.4 units/s only.`);
  assert.ok(maxSlip<.015);assert.ok(maxGroundError<.01);mixer.stopAllAction();mixer.uncacheRoot(gltf.scene);
});

test('seated candidate separates planted anticipation, flight, landing absorption and extension', { skip: !existsSync(file) }, async t => {
 const {gltf,mesh,mixer}=await loadCandidate();const clip=gltf.animations.find(a=>a.name==='RepaV6ReviewSequence');mixer.clipAction(clip).setLoop(THREE.LoopOnce,1).play();
 assert.equal(mesh.morphTargetInfluences.length,2);assert.ok(clip.tracks.some(a=>a.name.includes('morphTargetInfluences')));
 const pos=mesh.geometry.attributes.position,weights=mesh.geometry.attributes.skinWeight,joints=mesh.geometry.attributes.skinIndex;const hips=mesh.skeleton.bones.find(b=>b.name==='hips');const p=new THREE.Vector3();
 const footBones=mesh.skeleton.bones.map((b,i)=>/^foot[._]?[LR]$/.test(b.name)?i:-1).filter(i=>i>=0);
 const ids=Array.from({length:pos.count},(_,i)=>i).filter(i=>pos.getY(i)<.13&&[0,1,2,3].some(c=>footBones.includes(joints.getComponent(i,c))&&weights.getComponent(i,c)>.99));assert.ok(ids.length>20);
 const samples=[];
 for(const time of [4.56,4.75,4.89,5.15,5.30,5.48,6.5,7.95,8.06,8.17,8.4,8.59]){
  mixer.setTime(time);gltf.scene.updateMatrixWorld(true);mesh.skeleton.update();let low=Infinity;
  for(const i of ids){mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld);low=Math.min(low,p.y);}
  hips.getWorldPosition(p);samples.push({time,sole:low,hip:p.y});
 }
 for(const s of samples.filter(s=>s.time<4.9||s.time>=7.95))assert.ok(Math.abs(s.sole)<.015,`foot support ${JSON.stringify(s)}`);
 assert.ok(samples.find(s=>s.time===5.30).sole>.10);assert.ok(samples[0].hip-samples[2].hip>.08);
 assert.ok(samples.find(s=>s.time===8.59).hip-samples.find(s=>s.time===8.06).hip>.08);
 t.diagnostic(JSON.stringify(samples));mixer.stopAllAction();mixer.uncacheRoot(gltf.scene);
});

test('seated body and tail clear the seat and backrest proxy at transition samples', { skip: !existsSync(file) }, async t => {
 const {gltf,mesh,mixer}=await loadCandidate();const clip=gltf.animations.find(a=>a.name==='RepaV6ReviewSequence');mixer.clipAction(clip).setLoop(THREE.LoopOnce,1).play();const p=new THREE.Vector3();let seat=0,back=0;
 // Existing bench mesh dimensions; a 0.01-unit edge tolerance excludes intended contact.
 for(let frame=123;frame<=279;frame+=3){mixer.setTime(frame/30);gltf.scene.updateMatrixWorld(true);mesh.skeleton.update();
  for(let i=0;i<mesh.geometry.attributes.position.count;i++){
   mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld);
   if(Math.abs(p.x)<1.09&&Math.abs(p.z)<.39&&p.y>.45&&p.y<.53)seat++;
   const y=-p.z-.35,z=p.y-.94,by=Math.cos(.2)*y-Math.sin(.2)*z,bz=Math.sin(.2)*y+Math.cos(.2)*z;
   if(Math.abs(p.x)<1.09&&Math.abs(by)<.04&&Math.abs(bz)<.39)back++;
  }
 }
 assert.equal(seat,0);assert.equal(back,0);t.diagnostic('53 time samples, all skinned/morphed vertices: seat/backrest penetration samples 0 with 0.01-unit edge tolerance. Not continuous triangle collision.');mixer.stopAllAction();mixer.uncacheRoot(gltf.scene);
});

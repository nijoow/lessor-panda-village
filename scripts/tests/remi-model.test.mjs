import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { readGlb, encodeGlb, accessorInfo, readComponent } from '../lib/glb.mjs';
import { loadSource } from './helpers/load-source.mjs';
import { pngPixels } from './helpers/png-pixels.mjs';

const folder = new URL('../../.local-review/20261116-limbs-rings/final/', import.meta.url);
const model = new URL(process.env.REMI_TEST_ASSET ?? 'remi-rings.glb', folder);
const original = new URL('../../assets/player/source/remi-meshy-candidate-v2.glb', import.meta.url);
const skip = !existsSync(model);
if(process.env.REMI_TEST_ASSET) assert.ok(!skip, 'Explicit Remi candidate must exist');
const { REMI_REVIEW_MODEL: profile, REMI_SOURCE_MODEL: raw, ACTIVE_PLAYER_MODEL: active, resolveModelClip }=loadSource('src/domain/player/modelProfile.ts');
const { PLAYER_ANIM }=loadSource('src/constants/playerAnimations.ts');
const motion=JSON.parse(readFileSync(new URL('../../src/constants/playerLocomotion.json',import.meta.url)));

async function load(){
  const d=readGlb(model),json=structuredClone(d.json);delete json.images;delete json.materials;delete json.textures;
  for(const m of json.meshes)for(const p of m.primitives)delete p.material;
  const bytes=encodeGlb({json,bin:d.bin});const g=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
  let mesh;g.scene.traverse(o=>{if(o.isSkinnedMesh)mesh=o;});const mixer=new THREE.AnimationMixer(g.scene);
  const sample=(clip,t)=>{mixer.stopAllAction();const a=mixer.clipAction(clip).reset().setLoop(THREE.LoopOnce,1);a.clampWhenFinished=true;a.play();mixer.setTime(t);g.scene.updateMatrixWorld(true);mesh.skeleton.update();};
  return {g,mesh,mixer,sample};
}

test('Remi is an explicit review choice with its own actions and the default visiting player uses a separate asset',()=>{
  assert.notEqual(active.urls[0], profile.urls[0]);assert.equal(profile.id,'remi-review');assert.equal(raw.id,'remi-source');
  for(const action of Object.values(PLAYER_ANIM)){assert.ok(resolveModelClip(profile,action)?.startsWith('Remi'));assert.equal(resolveModelClip(raw,action),null);}
  assert.equal(profile.speeds.walk,motion.walk.speed);assert.equal(profile.speeds.run,motion.run.speed);
});

test('Remi preserves the supplied source and reduces the render mesh within its budget',{skip},()=>{
  assert.equal(createHash('sha256').update(readFileSync(original)).digest('hex'),'f09dc1abebd5c9ff920a5e7374db10766a8c78fc6eef9b4e2d69576d24d6ed37');
  const source=readGlb(original),d=readGlb(model);
  const triangles=j=>j.meshes.flatMap(m=>m.primitives).reduce((n,p)=>n+j.accessors[p.indices].count/3,0);
  assert.equal(triangles(source.json),710582);assert.ok(triangles(d.json)<=50000);
  assert.equal(d.json.skins[0].joints.length,19);assert.equal(d.json.animations.length,9);
  assert.ok(d.json.animations.every(a=>a.name.startsWith('Remi')));assert.ok(d.glb.length<12_000_000);
  assert.equal(d.json.materials[0].pbrMetallicRoughness.metallicFactor,0);
  const baseline=readGlb(new URL('../../.local-review/20261116-remi/final-boundary/remi-source.glb',import.meta.url));assert.ok(baseline.bin.equals(source.bin));
});

test('Remi actions have finite normalized skinning and remain above the ground',{skip},async t=>{
  const {g,mesh,sample}=await load();const weights=mesh.geometry.attributes.skinWeight,pos=mesh.geometry.attributes.position;
  for(let i=0;i<weights.count;i++){let sum=0;for(let c=0;c<4;c++){const w=weights.getComponent(i,c);assert.ok(w>=0&&Number.isFinite(w));sum+=w;}assert.ok(Math.abs(sum-1)<.0001);}
  const p=new THREE.Vector3();
  for(const clip of g.animations){let min=Infinity,span=0;for(let f=0;f<=40;f++){sample(clip,clip.duration*f/40);let left=Infinity,right=-Infinity;for(let i=0;i<pos.count;i+=3){mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld);assert.ok([p.x,p.y,p.z].every(Number.isFinite));min=Math.min(min,p.y);left=Math.min(left,p.x);right=Math.max(right,p.x);}span=Math.max(span,right-left);}t.diagnostic(`${clip.name}: ground min ${min.toFixed(4)}, width ${span.toFixed(3)}`);assert.ok(min>-.03,`${clip.name} ground penetration ${min}`);assert.ok(span<5,`${clip.name} unbounded deformation`);}
});

test('Remi walking and running contact matches the shared village speed',{skip},async t=>{
  const {g,mesh,sample}=await load();const pos=mesh.geometry.attributes.position,w=mesh.geometry.attributes.skinWeight,j=mesh.geometry.attributes.skinIndex,p=new THREE.Vector3();
  const feet=['L','R'].map(side=>Array.from({length:pos.count},(_,i)=>i).filter(i=>pos.getY(i)<.08&&[0,1,2,3].some(c=>w.getComponent(i,c)>.8&&mesh.skeleton.bones[j.getComponent(i,c)].name==='foot'+side)));
  assert.ok(feet.every(a=>a.length>10));
  for(const spec of Object.values(motion)){const clip=g.animations.find(c=>c.name===spec.clip.replace('Repa','Remi'));let error=0,slip=0;const ranges=new Map();for(let k=0;k<120;k++){const phase=k/120;sample(clip,phase*clip.duration);for(let side=0;side<2;side++){const local=(phase+side*.5)%1;if(local<.025||local>spec.stance-.025)continue;let low=Infinity,z=0;for(const i of feet[side]){mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld);low=Math.min(low,p.y);z+=p.z;}error=Math.max(error,Math.abs(low));z=z/feet[side].length+spec.speed*phase*clip.duration;const key=side+':'+Math.floor(phase+side*.5),r=ranges.get(key)??[z,z];r[0]=Math.min(r[0],z);r[1]=Math.max(r[1],z);ranges.set(key,r);slip=Math.max(slip,r[1]-r[0]);}}t.diagnostic(`${clip.name}: sole error ${error.toFixed(4)}, slip ${slip.toFixed(4)}`);assert.ok(error<.003);assert.ok(slip<.005);}
});

test('Remi decimation keeps UV boundaries geometrically closed',{skip},()=>{
  const d=readGlb(model),p=d.json.meshes[0].primitives[0];
  const positions=accessorInfo(d,p.attributes.POSITION),indices=accessorInfo(d,p.indices);
  const vertices=new Map(),ids=[];
  for(let i=0;i<positions.accessor.count;i++){
    const key=[0,1,2].map(c=>Math.round(readComponent(positions,i,c)*1e5)).join(',');
    if(!vertices.has(key))vertices.set(key,vertices.size);ids.push(vertices.get(key));
  }
  const edges=new Map();
  for(let i=0;i<indices.accessor.count;i+=3){
    const [a,b,c]=[0,1,2].map(k=>ids[readComponent(indices,i+k,0)]);
    for(const[x,y]of[[a,b],[b,c],[c,a]]){
      if(x===y)continue;const key=x<y?`${x}:${y}`:`${y}:${x}`;edges.set(key,(edges.get(key)??0)+1);
    }
  }
  // Tiny quantized degenerate edges are tolerated; the first unwelded reduction
  // exposed 26,134 edges and visibly opened across the body when skinned.
  assert.ok([...edges.values()].filter(n=>n===1).length<=4);
  assert.ok([...edges.values()].filter(n=>n>2).length<=4);
});

test('Remi wave stays planted like idle',{skip},async()=>{
  const {g,mesh,sample}=await load(),p=new THREE.Vector3(),position=mesh.geometry.attributes.position;
  const weights=mesh.geometry.attributes.skinWeight,joints=mesh.geometry.attributes.skinIndex;
  const feet=Array.from({length:position.count},(_,i)=>i).filter(i=>position.getY(i)<.08&&[0,1,2,3].some(c=>weights.getComponent(i,c)>.8&&mesh.skeleton.bones[joints.getComponent(i,c)].name.startsWith('foot')));
  const clip=g.animations.find(c=>c.name==='RemiWave');
  for(let f=0;f<=30;f++){
    sample(clip,clip.duration*f/30);let low=Infinity;
    for(const i of feet){mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld);low=Math.min(low,p.y);}
    assert.ok(Math.abs(low)<.006,`wave sole offset ${low}`);
  }
});

test('the outer Remi tail cannot follow the waving hand',{skip},async()=>{
  const {g,mesh,sample}=await load();const p=mesh.geometry.attributes.position,w=mesh.geometry.attributes.skinWeight,j=mesh.geometry.attributes.skinIndex;
  const tail=[];
  for(let i=0;i<p.count;i++){
    if(p.getX(i)<1.1||p.getY(i)>1.45||p.getZ(i)>.15)continue;
    tail.push(i);let arm=0;
    for(let c=0;c<4;c++)if(/^(arm|forearm|hand)R$/.test(mesh.skeleton.bones[j.getComponent(i,c)].name))arm+=w.getComponent(i,c);
    assert.ok(arm<.005,`tail vertex ${i} is attached to an arm (${arm})`);
  }
  assert.ok(tail.length>100);
  const wave=g.animations.find(c=>c.name==='RemiWave');sample(wave,0);
  const before=tail.map(i=>mesh.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld));
  for(const phase of [.25,.5,.75]){
    sample(wave,wave.duration*phase);
    for(let n=0;n<tail.length;n++){
      const after=mesh.getVertexPosition(tail[n],new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
      assert.ok(before[n].distanceTo(after)<.25,'waving stretches the tail');
    }
  }
});

test('Remi palms retain their shape while the waving wrist rotates',{skip},async()=>{
  const {g,mesh,sample}=await load();const position=mesh.geometry.attributes.position;
  const wave=g.animations.find(c=>c.name==='RemiWave');
  const d=readGlb(model),primitive=d.json.meshes[0].primitives[0];
  const texture=d.json.materials[primitive.material].pbrMetallicRoughness.baseColorTexture.index;
  const view=d.json.bufferViews[d.json.images[d.json.textures[texture].source].bufferView];
  const pixel=pngPixels(d.bin.subarray(view.byteOffset,view.byteOffset+view.byteLength)),uv=mesh.geometry.attributes.uv;
  for(const sign of [-1,1]){
    const palm=Array.from({length:position.count},(_,i)=>i).filter(i=>{
      const x=sign*position.getX(i),y=position.getY(i),z=position.getZ(i);
      const [r,g,b]=pixel(uv.getX(i),uv.getY(i));
      return x>.70&&x<1.10&&y>.60&&y<1.05&&z>.15&&r>210&&g>95&&g<210&&b>70&&b<190;
    });
    assert.ok(palm.length>8);
    const rest=palm.map(i=>new THREE.Vector3().fromBufferAttribute(position,i));
    const extremes=[];
    for(const axis of ['x','y','z'])for(const direction of [-1,1]){
      let best=0;
      for(let i=1;i<rest.length;i++)if(direction*rest[i][axis]>direction*rest[best][axis])best=i;
      extremes.push(best);
    }
    for(const phase of [0,.25,.5,.75,1]){
      sample(wave,wave.duration*phase);
      const posed=extremes.map(i=>mesh.getVertexPosition(palm[i],new THREE.Vector3()).applyMatrix4(mesh.matrixWorld));
      for(let a=0;a<extremes.length;a++)for(let b=a+1;b<extremes.length;b++){
        const difference=Math.abs(posed[a].distanceTo(posed[b])-rest[extremes[a]].distanceTo(rest[extremes[b]]));
        assert.ok(difference<.015,`wave distorts a palm by ${difference}`);
      }
    }
  }
});

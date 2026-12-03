import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { readGlb, accessorInfo, readComponent, encodeGlb } from '../lib/glb.mjs';

const source = new URL('../../.local-review/quality-review/repa-quality.glb', import.meta.url);
const active = new URL(process.env.REPA_QUALITY_TEST_ASSET ?? '../../public/models/player/repa-quality.glb', import.meta.url);
const gaits = JSON.parse(readFileSync(new URL('../../src/constants/playerLocomotion.json', import.meta.url)));
const skip = !existsSync(source) || !existsSync(active);
if (process.env.REPA_QUALITY_TEST_ASSET) assert.ok(existsSync(active), 'Explicit candidate must exist');
const accessor = (d,name) => accessorInfo(d,d.json.meshes[0].primitives[0].attributes[name]);
const imageHashes = d => {
  const base = new Set(d.json.materials.map(m => m.pbrMetallicRoughness?.baseColorTexture?.index).filter(i => i !== undefined).map(i => d.json.textures[i].source));
  return d.json.images.filter((_, i) => !base.has(i)).map(image => {
  const view=d.json.bufferViews[image.bufferView];
  return createHash('sha256').update(d.bin.subarray(view.byteOffset,view.byteOffset+view.byteLength)).digest('hex');
}).sort();
};

test('sculpt keeps the canonical face, complete UV atlas, non-color maps and rig while refining hands', {skip}, t => {
  const a=readGlb(source),b=readGlb(active);
  assert.deepEqual(imageHashes(b),imageHashes(a));
  const pa=accessor(a,'POSITION'),pb=accessor(b,'POSITION'),ua=accessor(a,'TEXCOORD_0'),ub=accessor(b,'TEXCOORD_0');
  const joints=accessor(a,'JOINTS_0'),weights=accessor(a,'WEIGHTS_0');
  assert.equal(pa.accessor.count,pb.accessor.count);
  const boneNames=d=>d.json.skins[0].joints.map(i=>d.json.nodes[i].name);
  assert.deepEqual(boneNames(b),boneNames(a));
  let protectedCount=0,handChanges=0,faceDelta=0;
  for(let i=0;i<pa.accessor.count;i++) {
    for(let c=0;c<2;c++) assert.equal(readComponent(ua,i,c),readComponent(ub,i,c));
    const delta=Math.hypot(...[0,1,2].map(c=>readComponent(pa,i,c)-readComponent(pb,i,c)));
    const influence=Array.from({length:4},(_,c)=>[boneNames(a)[readComponent(joints,i,c)],readComponent(weights,i,c)]);
    if(influence.some(([n,w])=>n==='head'&&w>.9)){protectedCount++;faceDelta=Math.max(faceDelta,delta);}
    if(influence.some(([n,w])=>n.startsWith('hand.')&&w>.65)&&delta>.001)handChanges++;
  }
  assert.ok(protectedCount>5000);assert.ok(faceDelta<1e-5,`face drift ${faceDelta}`);assert.ok(handChanges>100);
  t.diagnostic(`${protectedCount} head vertices preserved within ${faceDelta}; ${handChanges} mitten vertices refined`);
});

test('exported gait periods match the shared movement specification', {skip}, () => {
  const d=readGlb(active);
  for(const gait of Object.values(gaits)) {
    const clip=d.json.animations.find(a=>a.name===gait.clip);assert.ok(clip);
    const times=accessorInfo(d,clip.samplers[0].input);
    assert.ok(Math.abs(readComponent(times,times.accessor.count-1,0)-gait.period)<1e-6);
  }
  assert.ok(gaits.walk.speed>=2.5&&gaits.run.speed>=5);
});

test('knees bend forward with opposing arm swing instead of collapsing inward', {skip}, async t => {
  const d=readGlb(active),json=structuredClone(d.json);delete json.images;delete json.materials;delete json.textures;
  for(const mesh of json.meshes)for(const p of mesh.primitives)delete p.material;
  const bytes=encodeGlb({json,bin:d.bin});const g=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
  const mixer=new THREE.AnimationMixer(g.scene);
  for(const gait of Object.values(gaits)) {
    mixer.stopAllAction();const clip=g.animations.find(c=>c.name===gait.clip);mixer.clipAction(clip).reset().play();
    let lateral=0;const pairs=[];
    for(let f=0;f<80;f++) {
      mixer.setTime(clip.duration*f/80);g.scene.updateMatrixWorld(true);
      for(const side of ['L','R']) {
        const point=name=>g.scene.getObjectByName(name+side).getWorldPosition(new THREE.Vector3());
        const hip=point('leg'),knee=point('shin'),foot=point('foot'),hand=point('hand');
        const axis=foot.clone().sub(hip);const projected=hip.clone().addScaledVector(axis,knee.clone().sub(hip).dot(axis)/axis.lengthSq());
        lateral=Math.max(lateral,Math.abs(knee.x-projected.x));
        assert.ok(knee.z>=projected.z-.002,'knee must bend toward the front');
        if(side==='L')pairs.push([foot.z,hand.z]);
      }
    }
    const mean=c=>pairs.reduce((n,p)=>n+p[c],0)/pairs.length;
    const mx=mean(0),my=mean(1);let xy=0,xx=0,yy=0;
    for(const p of pairs){const x=p[0]-mx,y=p[1]-my;xy+=x*y;xx+=x*x;yy+=y*y;}
    const correlation=xy/Math.sqrt(xx*yy);
    t.diagnostic(`${gait.clip}: knee lateral deviation ${lateral.toFixed(4)}, arm/leg correlation ${correlation.toFixed(3)}`);
    assert.ok(lateral<.025);assert.ok(correlation<-.65);
  }
});

test('limb bends stay rounded and wrists follow forearms without stretching', {skip}, async t => {
  const d=readGlb(active),json=structuredClone(d.json);delete json.images;delete json.materials;delete json.textures;
  for(const mesh of json.meshes)for(const p of mesh.primitives)delete p.material;
  const bytes=encodeGlb({json,bin:d.bin});const g=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
  const mixer=new THREE.AnimationMixer(g.scene);
  const restLengths={};g.scene.updateMatrixWorld(true);
  for(const side of ['L','R'])for(const [a,b]of [['arm','forearm'],['forearm','hand'],['leg','shin'],['shin','foot']]){
    const x=g.scene.getObjectByName(a+side).getWorldPosition(new THREE.Vector3());
    const y=g.scene.getObjectByName(b+side).getWorldPosition(new THREE.Vector3());
    restLengths[a+side]=x.distanceTo(y);
  }
  for(const name of ['RepaIdle','RepaWalk','RepaRun']){
    mixer.stopAllAction();const clip=g.animations.find(c=>c.name===name);mixer.clipAction(clip).reset().play();
    let wristMax=0,kneeMax=0,stretchMax=0;
    for(let i=0;i<160;i++){
      mixer.setTime(clip.duration*i/160);g.scene.updateMatrixWorld(true);
      for(const side of ['L','R']){
        const bone=n=>g.scene.getObjectByName(n+side);
        const point=n=>bone(n).getWorldPosition(new THREE.Vector3());
        const direction=(a,b)=>point(b).sub(point(a));
        const handDirection=new THREE.Vector3(0,1,0).applyQuaternion(bone('hand').getWorldQuaternion(new THREE.Quaternion()));
        wristMax=Math.max(wristMax,direction('forearm','hand').angleTo(handDirection)*180/Math.PI);
        kneeMax=Math.max(kneeMax,direction('leg','shin').angleTo(direction('shin','foot'))*180/Math.PI);
        for(const [a,b]of [['arm','forearm'],['forearm','hand'],['leg','shin'],['shin','foot']]){
          stretchMax=Math.max(stretchMax,direction(a,b).length()/restLengths[a+side]);
        }
      }
    }
    t.diagnostic(`${name}: wrist ${wristMax.toFixed(1)}°, knee ${kneeMax.toFixed(1)}°, maximum bone length ratio ${stretchMax.toFixed(4)}`);
    assert.ok(wristMax<12,`${name} wrist kink`);
    assert.ok(kneeMax<(name==='RepaRun'?100:90),`${name} overfolded knee`);
    assert.ok(stretchMax<1.015,`${name} stretched limb`);
  }
});

test('the sculpt preserves other actions skinning transforms after joint correction', {skip}, async t => {
  const beforePath=new URL('../../.local-review/20261116-joints/before.glb',import.meta.url);
  if(!existsSync(beforePath)){t.skip('joint revision baseline not present');return;}
  async function rig(path){
    const d=readGlb(path),json=structuredClone(d.json);delete json.images;delete json.materials;delete json.textures;
    for(const mesh of json.meshes)for(const p of mesh.primitives)delete p.material;
    const b=encodeGlb({json,bin:d.bin});const g=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'');
    let mesh;g.scene.traverse(o=>{if(o.isSkinnedMesh)mesh=o;});
    return {g,mesh,m:new THREE.AnimationMixer(g.scene)};
  }
  const a=await rig(beforePath),b=await rig(active);
  for(const name of ['RepaSit','RepaJump','RepaWave','RepaDance']){
    for(const r of [a,b]){r.m.stopAllAction();r.m.clipAction(r.g.animations.find(c=>c.name===name)).reset().play();}
    const duration=a.g.animations.find(c=>c.name===name).duration;
    let maximum=0,vertexDelta=0;
    for(let f=0;f<24;f++){
      for(const r of [a,b]){r.m.setTime(duration*f/24);r.g.scene.updateMatrixWorld(true);r.mesh.skeleton.update();}
      for(let i=0;i<a.mesh.skeleton.boneMatrices.length;i++)maximum=Math.max(maximum,Math.abs(a.mesh.skeleton.boneMatrices[i]-b.mesh.skeleton.boneMatrices[i]));
      for(let i=0;i<a.mesh.geometry.attributes.position.count;i+=4){
        const pa=a.mesh.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(a.mesh.matrixWorld);
        const pb=b.mesh.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(b.mesh.matrixWorld);
        vertexDelta=Math.max(vertexDelta,pa.distanceTo(pb));
      }
    }
    t.diagnostic(`${name}: skinning matrix delta ${maximum}, deformed surface delta ${vertexDelta}`);
    // The user-authorized leg sculpt changes the surface. The existing pose
    // transforms must still be preserved, separately from the new silhouette.
    assert.ok(maximum<.001,`${name} skeleton pose changed while sculpting`);
  }
});

test('the lower-body sculpt preserves UVs, non-color maps and movement settings', {skip}, t => {
  const beforePath=new URL('../../.local-review/20261116-joints/before.glb',import.meta.url);
  const settingsPath=new URL('../../.local-review/20261116-joints/movement.json',import.meta.url);
  if(!existsSync(beforePath)||!existsSync(settingsPath)){t.skip('joint revision baseline not present');return;}
  const a=readGlb(beforePath),b=readGlb(active);
  for(const name of ['TEXCOORD_0']){
    const aa=accessor(a,name),bb=accessor(b,name);
    assert.equal(aa.accessor.count,bb.accessor.count);
    for(let i=0;i<aa.accessor.count;i++)for(let c=0;c<aa.elementCount;c++)
      assert.ok(Math.abs(readComponent(aa,i,c)-readComponent(bb,i,c))<1e-6,`${name} rest shape changed`);
  }
  assert.deepEqual(gaits,JSON.parse(readFileSync(settingsPath)));
  assert.deepEqual(imageHashes(a),imageHashes(b));
});

import assert from 'node:assert/strict';import {readFileSync,writeFileSync} from 'node:fs';import {join} from 'node:path';import {createRequire} from 'node:module';
import {readGlb,encodeGlb,assertSkinWeights} from '../../lib/glb.mjs';import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';import * as T from 'three';
const req=createRequire(import.meta.url),validator=createRequire(req.resolve('@gltf-transform/cli'))('gltf-validator');
const [high,low,out]=process.argv.slice(2);const report={};
async function scene(d){const j=structuredClone(d.json);delete j.materials;delete j.images;delete j.textures;for(const m of j.meshes)for(const p of m.primitives)delete p.material;const raw=encodeGlb({json:j,bin:d.bin});const g=await new GLTFLoader().parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),'');let face,body;g.scene.traverse(o=>{if(o.isSkinnedMesh){if(o.morphTargetDictionary)face=o;else body=o;}});return{g,mix:new T.AnimationMixer(g.scene),face,body};}
for(const w of ['Repa','Remi']){
 const h=readGlb(join(high,w+'.glb')),l=readGlb(join(low,w+'.glb'));const b=readFileSync(join(low,w+'.glb'));const {issues}=await validator.validateBytes(new Uint8Array(b),{maxIssues:150});
 for(const m of l.json.meshes)for(const p of m.primitives)assertSkinWeights(l,p,l.json.skins[0].joints.length);
 const a=await scene(h),c=await scene(l);assert.deepEqual(a.face.morphTargetDictionary,c.face.morphTargetDictionary);
 const pos=o=>o.geometry.getAttribute('position'),n=pos(a.face).count;assert.equal(n,pos(c.face).count);
 function key(mesh,i){const at=mesh.geometry.attributes;return [...[0,1,2].map(k=>at.position.getComponent(i,k)),...[0,1,2,3].map(k=>at.skinIndex.getComponent(i,k)),...[0,1,2,3].map(k=>at.skinWeight.getComponent(i,k))].map(v=>v.toFixed(5)).join(',');}
 const full=new Set(Array.from({length:pos(a.body).count},(_,i)=>key(a.body,i)));
 assert.ok(Array.from({length:pos(c.body).count},(_,i)=>full.has(key(c.body,i))).every(Boolean));
 let delta=0;assert.equal(a.g.animations.length,c.g.animations.length);
 for(const clip of a.g.animations){
  const cg=c.g.animations.find(q=>q.name===clip.name);assert.ok(cg);assert.ok(Math.abs(cg.duration-clip.duration)<1e-4);
  for(let k=0;k<12;k++){
   for(const [o,q] of [[a,clip],[c,cg]]){o.mix.stopAllAction();o.mix.clipAction(q).reset().play();o.mix.setTime(q.duration*k/12);o.g.scene.updateMatrixWorld(true);o.face.skeleton.update();}
   a.face.morphTargetInfluences.forEach((val,i)=>assert.ok(Math.abs(val-c.face.morphTargetInfluences[i])<1e-5));
   for(let i=0;i<n;i+=97){const v=a.face.getVertexPosition(i,new T.Vector3()),v2=c.face.getVertexPosition(i,new T.Vector3());delta=Math.max(delta,v.distanceTo(v2));}
  }
 }
 report[w]={bytes:b.length,triangles:l.json.meshes.flatMap(m=>m.primitives).reduce((s,p)=>s+l.json.accessors[p.indices].count/3,0),sampledFaceDelta:delta,errors:issues.numErrors,warnings:issues.numWarnings,substantive:issues.messages.filter(x=>x.severity<=1).slice(0,10)};
}
writeFileSync(out,JSON.stringify(report,null,2));console.log(report);for(const v of Object.values(report)){assert.equal(v.errors,0);assert.ok(v.sampledFaceDelta<.00015);}

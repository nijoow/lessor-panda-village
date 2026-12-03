import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {AnimationMixer,Vector3} from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {readGlb,encodeGlb} from '../../lib/glb.mjs';

const [directory,measurements,out]=process.argv.slice(2);
const report={};
for(const who of ['Repa','Remi']){
  const native=JSON.parse(readFileSync(join(measurements,who+'-native.json')));
  const glb=readGlb(join(directory,who+'.glb'));
  delete glb.json.images;delete glb.json.textures;delete glb.json.materials;
  for(const mesh of glb.json.meshes)for(const p of mesh.primitives)delete p.material;
  const bytes=encodeGlb(glb);
  const result=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
  let coat;
  result.scene.traverse(o=>{if(o.isSkinnedMesh && !o.morphTargetDictionary)coat=o;});
  const pos=coat.geometry.attributes.position,at=new Map();
  const key=(x,y,z)=>[x,y,z].map(k=>Math.round(k*100000)).join(',');
  const vec=new Vector3();
  for(let i=0;i<pos.count;i++)at.set(key(pos.getX(i),pos.getY(i),pos.getZ(i)),i);
  const indices=native.bind.map(p=>{
    const id=at.get(key(...p));
    if(id!==undefined)return id;
    let best=-1,distance=3e-6;
    for(let i=0;i<pos.count;i++){
      const d=Math.hypot(pos.getX(i)-p[0],pos.getY(i)-p[1],pos.getZ(i)-p[2]);
      if(d<distance){best=i;distance=d;}
    }
    assert.ok(best>=0,'bind sample missing');return best;
  });
  const mixer=new AnimationMixer(result.scene);
  let worst=0;
  for(const shot of native.shots){
    const clip=result.animations.find(a=>a.name===shot.action);assert.ok(clip);
    mixer.stopAllAction();mixer.clipAction(clip).reset().play();mixer.setTime(shot.time);
    result.scene.updateMatrixWorld(true);coat.skeleton.update();
    for(const [n,id] of indices.entries()){
      const a=coat.localToWorld(coat.getVertexPosition(id,vec)),[x,y,z]=shot.positions[n];
      worst=Math.max(worst,Math.hypot(a.x-x,a.y-y,a.z-z));
    }
  }
  report[who]={samples:indices.length,poses:native.shots.length,maxVertexDistance:worst};
  assert.ok(worst<.0005,JSON.stringify(report));
}
writeFileSync(out,JSON.stringify(report,null,2)+'\n');
console.log(report);

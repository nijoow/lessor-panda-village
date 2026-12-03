// Check the exported GLB in the same Three.js skinning model used by the game.
// Usage: node scripts/check-character-joint-loops.mjs DIRECTORY [report.json]
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { readGlb, encodeGlb, assertSkinWeights } from './lib/glb.mjs';

const [dir, destination] = process.argv.slice(2);
const result = {};
const vec = () => new T.Vector3();

const correlation = (a,b) => {
  const mean = x => x.reduce((v,n)=>v+n,0)/x.length;
  const ca = a.map(x=>x-mean(a)), cb=b.map(x=>x-mean(b));
  return ca.reduce((s,x,i)=>s+x*cb[i],0)/Math.sqrt(ca.reduce((s,x)=>s+x*x,0)*cb.reduce((s,x)=>s+x*x,0));
};
for (const who of ['Repa','Remi']) {
  const path = join(dir,who+'.glb'), d=readGlb(path), j=structuredClone(d.json);
  assert.equal(j.animations.length,9);
  for(const node of j.nodes.filter(n=>n.mesh!==undefined&&n.skin!==undefined)) for(const pr of j.meshes[node.mesh].primitives) assertSkinWeights(d,pr,j.skins[node.skin].joints.length);
  // Only remove image decoding; positions, weights, inverse bind matrices and actions are unmodified.
  delete j.images; delete j.textures;
  for (const mat of j.materials) { delete mat.normalTexture; delete mat.pbrMetallicRoughness.baseColorTexture; }
  const bin=encodeGlb({json:j,bin:d.bin});
  const g=await new GLTFLoader().parseAsync(bin.buffer.slice(bin.byteOffset,bin.byteOffset+bin.length),'');
  const mixer=new T.AnimationMixer(g.scene), arms=[],body=[];
  g.scene.traverse(o=>{if(o.isSkinnedMesh)(o.name.includes('sleeve')?arms:body).push(o)});
  assert.equal(arms.length,2);assert.ok(body.length>=1);
  const bones=arms[0].skeleton.bones, find=n=>bones.find(b=>b.name===n);
  const armNames=/^(arm|forearm|hand)[LR]$/;
  let trunkVertices=0, maxArmWeight=0;
  for(const o of body) {
    const {skinWeight:w,skinIndex:s}=o.geometry.attributes;
    for(let i=0;i<w.count;i++){trunkVertices++;for(let c=0;c<4;c++)
      if(armNames.test(o.skeleton.bones[s.getComponent(i,c)].name))maxArmWeight=Math.max(maxArmWeight,w.getComponent(i,c));}
  }
  assert.equal(maxArmWeight,0);
  const analysis=arms.map(o=>{
    const pos=o.geometry.attributes.position,uv=o.geometry.attributes.uv,ind=o.geometry.index;
    const edges=new Map(),tris=[],rings=new Map();
    for(let i=0;i<pos.count;i++){
      const v=uv.getY(i).toFixed(5);
      if(!rings.has(v))rings.set(v,new Map());
      rings.get(v).set(Math.round(uv.getX(i)*32)%32,i);
    }
    for(let k=0;k<ind.count;k+=3){
      const ids=[0,1,2].map(c=>ind.getX(k+c));for(let l=0;l<3;l++){
        const a=ids[l],b=ids[(l+1)%3],key=[Math.min(a,b),Math.max(a,b)].join(',');
        const len=vec().fromBufferAttribute(pos,a).distanceTo(vec().fromBufferAttribute(pos,b));edges.set(key,[a,b,len]);
      }
      const tex=(axis)=>ids.reduce((n,i)=>n+uv.getComponent(i,axis),0)/3;
      const u=tex(0),t=(1-tex(1))*1.22-.2; // GLTF flips the Blender UV vertically.
      if([[.50,.725,.058,.066],[.437,.837,.024,.032],[.5,.868,.028,.035],[.563,.837,.024,.032]].some(([a,b,r,h])=>((u-(a-.106))/r)**2+((t-b)/h)**2<.92))tris.push(ids);
    }
    const loopRows=[...rings.entries()].filter(([v,row])=>row.size===32&&((1-v)*1.22-.2)>.30&&((1-v)*1.22-.2)<.57).map(([,row])=>Array.from({length:32},(_,i)=>row.get(i)));
    assert.ok(loopRows.length>=3); assert.ok(tris.length>0);
    const area=(pts,row)=>{const sum=vec();for(let i=0;i<32;i++)sum.add(vec().crossVectors(pts[row[i]],pts[row[(i+1)%32]]));return sum.length()/2;};
    const bind=Array.from({length:pos.count},(_,i)=>vec().fromBufferAttribute(pos,i));
    return {o,edges:[...edges.values()],tris,rows:loopRows,rest:loopRows.map(row=>area(bind,row)),area};
  });
  const clips={};
  for(const kind of ['Idle','Walk','Run','Wave','Sit','Jump','SitDown','StandUp','Dance']){
    const clip=g.animations.find(c=>c.name===who+kind);assert.ok(clip);
    const r={minEdgeRatio:Infinity,maxEdgeRatio:0,minElbowAreaRatio:Infinity,maxElbowAreaRatio:0};
    let padsVisible=0,padSamples=0;const hands=[],feet=[];
    for(let step=0;step<32;step++){
      mixer.stopAllAction();mixer.clipAction(clip).reset().play();mixer.setTime(clip.duration*step/32);
      g.scene.updateMatrixWorld(true);[...arms,...body].forEach(o=>o.skeleton.update());
      const rel=n=>find(n).getWorldPosition(vec()).sub(find('spine').getWorldPosition(vec()));
      hands.push(rel('handR').z-rel('handL').z);feet.push(rel('footR').z-rel('footL').z);
      if(kind==='Idle' && step%8===0)[...arms,...body].forEach(o=>o.computeBoundingSphere());
      for(const {o,edges,tris,rows,area,rest} of analysis){
        const parr=Array.from({length:o.geometry.attributes.position.count},(_,i)=>o.localToWorld(o.getVertexPosition(i,vec())));
        for(const [a,b,l] of edges){const ratio=parr[a].distanceTo(parr[b])/l;r.minEdgeRatio=Math.min(r.minEdgeRatio,ratio);r.maxEdgeRatio=Math.max(r.maxEdgeRatio,ratio);}
        rows.forEach((row,i)=>{const z=area(parr,row)/rest[i];r.minElbowAreaRatio=Math.min(r.minElbowAreaRatio,z);r.maxElbowAreaRatio=Math.max(r.maxElbowAreaRatio,z);});
        if(kind==='Idle' && step%8===0){
          for(const ids of tris){
            const c=ids.reduce((p,i)=>p.add(parr[i]),vec()).divideScalar(3);
            const ray=new T.Raycaster(c.clone().add(new T.Vector3(0,0,5)),new T.Vector3(0,0,-1));
            const hit=ray.intersectObjects([...arms,...body],false)[0];
            if(hit && hit.point.distanceTo(c)<.0003)padsVisible++;
            padSamples++;
          }
        }
      }
    }
    if(kind==='Idle')Object.assign(r,{padsVisible,padSamples});
    if(kind==='Walk'||kind==='Run')r.armFootCorrelation=correlation(hands,feet);
    clips[kind]=r;
  }
  result[who]={sha256:createHash('sha256').update(readFileSync(path)).digest('hex'),trunkVertices,maxArmWeight,clips};
}
if(destination)writeFileSync(destination,JSON.stringify(result,null,2)+'\n');
for(const [who,r] of Object.entries(result)){
  for(const kind of ['Idle','Walk','Run']){
    const c=r.clips[kind];console.log(who,kind,c);assert.ok(c.minEdgeRatio>.75&&c.maxEdgeRatio<1.25);
    assert.ok(c.minElbowAreaRatio>.87&&c.maxElbowAreaRatio<1.13);
    if(kind==='Idle')assert.equal(c.padsVisible,0);else assert.ok(c.armFootCorrelation<-.78);
  }
}

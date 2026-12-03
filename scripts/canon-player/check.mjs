// node scripts/canon-player/check.mjs GLB_DIR REPORT.json [BIND_MANIFEST_DIR]
// Samples the exported GLBs (glTF-flipped UV, inverse bind matrices and baked clips).
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {readGlb,encodeGlb,assertSkinWeights} from '../lib/glb.mjs';
const [dir,destination,landmarks=dir]=process.argv.slice(2);const result={},issues=[];
const vec=()=>new T.Vector3(),key=p=>p.map(n=>n.toFixed(5)).join(',');
const avg=v=>v.reduce((s,n)=>s+n,0)/v.length;
const corr=(a,b)=>{const x=a.map(n=>n-avg(a)),y=b.map(n=>n-avg(b));return x.reduce((s,t,i)=>s+t*y[i],0)/Math.sqrt(x.reduce((s,t)=>s+t*t,0)*y.reduce((s,t)=>s+t*t,0));};
const area=pts=>{const n=vec();for(let i=0;i<pts.length;i++)n.add(vec().crossVectors(pts[i],pts[(i+1)%pts.length]));return n.length()/2;};
for(const who of ['Repa','Remi']){
 const file=join(dir,who+'.glb'),d=readGlb(file),j=structuredClone(d.json),auth=JSON.parse(readFileSync(join(landmarks,who+'-geometry.json')));
 const hash=createHash('sha256').update(readFileSync(file)).digest('hex');assert.equal(hash,auth.glbSHA256);
 assert.equal(j.meshes.length,1);assert.equal(j.meshes[0].primitives.length,1);assert.equal(j.materials.length,1);assert.equal(j.images.length,1);assert.equal(j.animations.length,9);assert.equal(j.skins.length,1);
 const prim=j.meshes[0].primitives[0];assertSkinWeights(d,prim,j.skins[0].joints.length);
 delete j.images;delete j.textures;delete j.materials[0].pbrMetallicRoughness.baseColorTexture;
 const bytes=encodeGlb({json:j,bin:d.bin});const g=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
 let mesh;g.scene.traverse(o=>{if(o.isSkinnedMesh)mesh=o});assert.ok(mesh);const mixer=new T.AnimationMixer(g.scene);
 const {position:pos,skinWeight:weights,skinIndex:joints,uv}=mesh.geometry.attributes,ix=mesh.geometry.index, map=new Map(),bones=mesh.skeleton.bones;
 const arm=/^(upper_arm|forearm|paw|clavicle|elbow_roll)[LR]$/;let core=0,armOnCore=0;
 for(let i=0;i<pos.count;i++){const p=[pos.getX(i),pos.getY(i),pos.getZ(i)];map.set(key(p),i);
  if(Math.abs(p[0])<.37&&p[1]>.57&&p[1]<1.13&&p[2]>.27){core++;for(let k=0;k<4;k++)if(arm.test(bones[joints.getComponent(i,k)].name))armOnCore=Math.max(armOnCore,weights.getComponent(i,k));}
 }
 assert.ok(core>15);assert.equal(armOnCore,0);
 const lookup=p=>{const id=map.get(key([p[0],p[2],-p[1]]));assert.notEqual(id,undefined,'Missing bind landmark');return id;};
 const sides=['R','L'];const elbows=sides.flatMap(s=>auth.elbowLoops[s].map(row=>row.map(lookup)));
 const sole=Object.fromEntries(sides.map(s=>[s,auth.soles[s].map(lookup)]));
 const rest=elbows.map(row=>area(row.map(i=>vec().fromBufferAttribute(pos,i))));
 const palm=[];for(let k=0;k<ix.count;k+=3){const ids=[0,1,2].map(n=>ix.getX(k+n));const u=(avg(ids.map(i=>uv.getX(i)))*1536-8)/780,v=(avg(ids.map(i=>uv.getY(i)))*1536-724)/360;
  if([[.389,.751,.052,.056],[.329,.839,.022,.023],[.390,.86,.025,.026],[.449,.841,.022,.023]].some(([a,b,w,h])=>((u-a)/w)**2+((v-b)/h)**2<.86))palm.push(ids);
 }
 assert.ok(palm.length>=8);
 const clips={};
 for(const clip of g.animations){
  const kind=clip.name.slice(who.length),gait=kind==='Walk'||kind==='Run',run=kind==='Run',duty=run?.28:.50,speed=run?5.2:2.8;
  const m={minElbowArea:Infinity,maxElbowArea:0};const soleHeight=[],contacts={},hands=[],feet=[];let visible=0,total=0;const n=64;
  for(let k=0;k<n;k++){
   const phi=k/n;mixer.stopAllAction();mixer.clipAction(clip).reset().play();mixer.setTime(clip.duration*phi);g.scene.updateMatrixWorld(true);mesh.skeleton.update();
   const p=i=>mesh.localToWorld(mesh.getVertexPosition(i,vec()));
   elbows.forEach((row,j)=>{const q=area(row.map(p))/rest[j];m.minElbowArea=Math.min(m.minElbowArea,q);m.maxElbowArea=Math.max(m.maxElbowArea,q);});
   const b=n=>bones.find(v=>v.name===n).getWorldPosition(vec());hands.push(b('pawR').z-b('pawL').z);feet.push(b('footR').z-b('footL').z);
   if(gait)for(const s of sides){
    const cycle=phi+(s==='L'?.5:0),phase=cycle%1;const points=sole[s].map(p);soleHeight.push(...points.map(v=>v.y));
    if(phase<=duty){const id=s+Math.floor(cycle);(contacts[id]??=[]).push([avg(points.map(v=>v.z))+phi*clip.duration*speed,avg(points.map(v=>v.y))]);}
   }
   if((kind==='Idle' && k%16===0)||(kind==='Wave' && k===32)){
    mesh.computeBoundingSphere();
    for(const tri of palm){
     const center=tri.reduce((v,i)=>v.add(p(i)),vec()).divideScalar(3);const ray=new T.Raycaster(center.clone().add(new T.Vector3(0,0,5)),new T.Vector3(0,0,-1));
     const hit=ray.intersectObject(mesh,false)[0];total++;if(hit&&hit.point.distanceTo(center)<.00035)visible++;
    }
   }
  }
  if(total){m.frontPadSamples=total;m.frontPadVisible=visible;}
  if(gait){
   m.footRangeY=[Math.min(...soleHeight),Math.max(...soleHeight)];m.maxPlantedSlide=Math.max(...Object.values(contacts).map(r=>Math.max(...r.map(p=>p[0]))-Math.min(...r.map(p=>p[0]))));m.plantedHeightError=Math.max(...Object.values(contacts).flat().map(p=>Math.abs(p[1]-.003)));m.armFootCorrelation=corr(hands,feet);
   if(!(m.minElbowArea>.88&&m.maxElbowArea<1.12&&m.maxPlantedSlide<.018&&m.plantedHeightError<.013&&m.armFootCorrelation<-.75&&m.footRangeY[0]>-.013))issues.push([who,kind,m]);
  }
  if(kind==='Idle'&&visible>0)issues.push([who,'palm at rest',visible,total]);
  if(kind==='Wave'&&visible<3)issues.push([who,'no exposed wave paw',visible,total]);
  clips[kind]=m;
 }
 result[who]={hash,vertices:pos.count,triangles:ix.count/3,bones:bones.length,skinPrimitives:1,coreVertices:core,armOnCore,clips};
}
writeFileSync(destination,JSON.stringify({result,issues},null,2));console.log(JSON.stringify(issues.length?issues:result,null,2));assert.deepEqual(issues,[]);

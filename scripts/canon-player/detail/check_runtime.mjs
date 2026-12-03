// node check_runtime.mjs V2_GLB_DIR V1_GLB_DIR NATIVE_V1_DIR REPORT
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {readGlb,encodeGlb,assertSkinWeights} from '../../lib/glb.mjs';
const require=createRequire(import.meta.url),cliRequire=createRequire(require.resolve('@gltf-transform/cli'));
const validator=cliRequire('gltf-validator');
const [directory,old,landmarks,out,revision]=process.argv.slice(2);const report={};
const reauthoredGait = revision === "stride-v9";
const stride = reauthoredGait ? JSON.parse(readFileSync(new URL('../../../src/constants/playerStride.json',import.meta.url))) : null;
const reauthoredArms = revision === "gesture-v7" || revision === "polish-v8" || reauthoredGait;
async function load(d){
 const j=structuredClone(d.json);delete j.images;delete j.textures;delete j.materials;
 for(const m of j.meshes)for(const p of m.primitives)delete p.material;
 const b=encodeGlb({json:j,bin:d.bin});const g=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'');
 const m=new T.AnimationMixer(g.scene),geometry=[];g.scene.traverse(o=>{if(o.isSkinnedMesh)geometry.push(o);});
 return {g,m,geometry};
}
const vec=()=>new T.Vector3(),key=v=>v.map(n=>n.toFixed(5)).join(',');
function ids(mesh,p0){
 const pos=mesh.geometry.attributes.position,lookup=new Map();
 for(let i=0;i<pos.count;i++)lookup.set(key([pos.getX(i),pos.getY(i),pos.getZ(i)]),i);
 return p0.map(p=>{const i=lookup.get(key([p[0],p[2],-p[1]]));assert.notEqual(i,undefined,'Missing v1 bind landmark');return i;});
}
const sample=(o,a,t)=>{o.m.stopAllAction();o.m.clipAction(a).reset().play();o.m.setTime(t);o.g.scene.updateMatrixWorld(true);for(const m of o.geometry)m.skeleton.update();};
for(const who of ['Repa','Remi']){
 const file=join(directory,who+'.glb'),bytes=readFileSync(file),d=readGlb(file),j=d.json,auth=JSON.parse(readFileSync(join(landmarks,who+'-geometry.json')));
 const valid=await validator.validateBytes(new Uint8Array(bytes),{maxIssues:1000,uri:who+'.glb'});
 const issues=valid.issues;
 const g=await load(d),prev=await load(readGlb(join(old,who+'.glb')));assert.equal(g.geometry.length,2);
 assert.equal(j.skins.length,1);assert.equal(j.materials.length,1);assert.equal(j.images.length,3);
 const pbr=j.materials[0].pbrMetallicRoughness;assert.ok(pbr.baseColorTexture&&pbr.metallicRoughnessTexture&&j.materials[0].normalTexture);
 for(const m of j.meshes){assert.equal(m.primitives.length,1);for(const p of m.primitives){assertSkinWeights(d,p,j.skins[0].joints.length);assert.equal(Object.keys(p.attributes).filter(k=>k.startsWith('TEXCOORD')).length,1);}}
 const face=g.geometry.find(o=>o.morphTargetDictionary),body=g.geometry.find(o=>!o.morphTargetDictionary),v1=prev.geometry[0];assert.ok(face&&body);
 const names=Object.keys(face.morphTargetDictionary);assert.deepEqual([...names].sort(),['Blink.L','Blink.R','BrowUp','JawOpen','MouthRound','Smile'].sort());
 const points=Object.values(auth.soles).flat(1);
 if(!reauthoredArms)points.push(...Object.values(auth.elbowLoops).flat(2));
 const idA=ids(body,points),idB=ids(v1,points);let maxPositionDelta=0,maxBoneMatrixDelta=0,worstBone="";const peak={};
 assert.equal(j.animations.length,9);
 for(const clip of g.g.animations){
  const before=prev.g.animations.find(c=>c.name===clip.name);assert.ok(before);const motion = clip.name.slice(who.length).toLowerCase();
  const newCycle = reauthoredGait && (motion==='walk'||motion==='run');
  assert.ok(Math.abs(clip.duration-(newCycle?stride[motion].frames/100:before.duration))<1e-4);
  assert.ok(clip.tracks.some(tr=>tr.name.endsWith('morphTargetInfluences')),clip.name+' missing facial track');
  const kind=clip.name.slice(who.length),frames=['Walk','Run','Idle'].includes(kind)?64:24;
  let maxBlink=0;
  for(let k=0;k<frames;k++){
   const phase=k/frames;sample(g,clip,clip.duration*phase);sample(prev,before,before.duration*phase);
   const a=vec(),b=vec();for(let n=0;!newCycle && n<points.length;n++){
    body.localToWorld(body.getVertexPosition(idA[n],a));v1.localToWorld(v1.getVertexPosition(idB[n],b));maxPositionDelta=Math.max(maxPositionDelta,a.distanceTo(b));
   }
   for(const bone of body.skeleton.bones){
    // The v9 gait and the new knee chain are checked against native poses and ground motion.
    if(newCycle || (reauthoredGait && /^(thigh|shin|calf_coat)[LR]$/.test(bone.name)))continue;
    // v7 rebinds these chains. gesture/check_export.mjs compares their actual skinned surfaces to Blender.
    if(reauthoredArms && /^(clavicle|upper_arm|forearm|elbow_roll|paw)[LR]$/.test(bone.name))continue;
    const other=v1.skeleton.bones.find(o=>o.name===bone.name);assert.ok(other);
    bone.matrixWorld.elements.forEach((v,i)=>{
      const error=Math.abs(v-other.matrixWorld.elements[i]);
      if(error>maxBoneMatrixDelta){maxBoneMatrixDelta=error;worstBone=kind+" "+bone.name+" phase "+phase;}
    });
   }
   const w=face.morphTargetInfluences;assert.ok(w.every(v=>Number.isFinite(v)&&v>=-.0001&&v<=1.0001));maxBlink=Math.max(maxBlink,w[face.morphTargetDictionary['Blink.L']]);
  }
  peak[kind]=maxBlink;
 }
 const tri=j.meshes.reduce((s,m)=>s+m.primitives.reduce((n,p)=>n+j.accessors[p.indices].count/3,0),0);
 report[who]={sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,triangles:tri,drawPrimitives:2,bones:j.skins[0].joints.length,morphs:names,clips:j.animations.length,sampledLandmarks:points.length,maxPositionDelta,maxBoneMatrixDelta,peakBlinkByClip:peak,validator:{errors:issues.numErrors,warnings:issues.numWarnings,infos:issues.numInfos,codes:[...new Set(issues.messages.map(m=>m.code))],substantive:issues.messages.filter(m=>m.severity<=1).slice(0,30)}};
 assert.ok(peak.Idle>.95);assert.ok(maxPositionDelta<.0002,who+' body gait changed: '+maxPositionDelta);assert.ok(maxBoneMatrixDelta<.0001,worstBone+" matrix difference "+maxBoneMatrixDelta);
}
writeFileSync(out,JSON.stringify(report,null,2)+'\n');
for(const [who,r]of Object.entries(report))console.log(who,r.triangles,r.bytes,'gait delta',r.maxPositionDelta,'validator',JSON.stringify(r.validator));
for(const r of Object.values(report))assert.equal(r.validator.errors,0);

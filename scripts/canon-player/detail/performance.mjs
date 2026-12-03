// Blender action slots keep facial controls editable in the blend. Explicitly
// bind those very same sampled weights to every exported glTF clip: some
// Blender versions export a KEY slot only for the currently active action.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {readGlb,writeGlb,accessorInfo,readComponent} from '../../lib/glb.mjs';
const [dir,who]=process.argv.slice(2),file=join(dir,who+'.glb'),metaPath=join(dir,who+'-detail.json');
const perf=JSON.parse(readFileSync(join(dir,who+'-performance.json'))),meta=JSON.parse(readFileSync(metaPath));
const {json,bin}=readGlb(file);assert.equal(json.meshes.length,2);const fi=json.nodes.findIndex(n=>n.mesh!==undefined&&json.meshes[n.mesh].extras?.targetNames);
const names=json.meshes[json.nodes[fi].mesh].extras.targetNames;assert.deepEqual(names,meta.morphs);
const blocks=[bin];let len=bin.length;
function accessor(values,limits){
 const pad=(4-len%4)%4;if(pad){blocks.push(Buffer.alloc(pad));len+=pad;}
 const buf=Buffer.alloc(values.length*4);values.forEach((v,i)=>buf.writeFloatLE(v,4*i));
 const view=json.bufferViews.push({buffer:0,byteOffset:len,byteLength:buf.length})-1;blocks.push(buf);len+=buf.length;
 return json.accessors.push({bufferView:view,componentType:5126,count:values.length,type:'SCALAR',...limits})-1;
}
for(const a of json.animations){
 const raw=perf[a.name];assert.ok(raw);
 const rows=[raw[0]];for(let i=1;i<raw.length-1;i++){
  const [t,v]=raw[i],[ts,s]=rows.at(-1),[tz,z]=raw[i+1],mix=(t-ts)/(tz-ts);
  if(v.some((n,k)=>Math.abs(n-(s[k]*(1-mix)+z[k]*mix))>1e-6))rows.push(raw[i]);
 }rows.push(raw.at(-1));
 const input=accessor(rows.map(r=>r[0]),{min:[0],max:[rows.at(-1)[0]]}),output=accessor(rows.flatMap(r=>r[1]),{});
 const existing=a.channels.find(ch=>ch.target.path==='weights'&&ch.target.node===fi);
 const sampler={input,output,interpolation:'LINEAR'};if(existing){a.samplers[existing.sampler]=sampler;}else a.channels.push({sampler:a.samplers.push(sampler)-1,target:{node:fi,path:'weights'}});
}
// The Blender wrapper is identity and never animated. Put skinned mesh
// nodes at scene root, as glTF requires for portable skin transforms.
for(const s of json.scenes){
 for(const root of [...s.nodes]){
  const n=json.nodes[root];if(!n.children?.some(i=>json.nodes[i].skin!==undefined))continue;
  assert.ok(!n.matrix&&!n.translation&&!n.rotation&&!n.scale);
  assert.ok(!json.animations.some(a=>a.channels.some(c=>c.target.node===root)));
  const children=n.children.filter(i=>json.nodes[i].skin!==undefined);
  n.children=n.children.filter(i=>!children.includes(i));s.nodes.push(...children);
 }
}
// A constant-colour UV island may have no MikkTSpace gradient. Choose a
// unit surface tangent from its normal, instead of shipping a zero vector.
const packed=Buffer.concat(blocks);let repaired=0;
for(const mesh of json.meshes)for(const p of mesh.primitives){
 const tan=accessorInfo({json,bin:packed},p.attributes.TANGENT),nor=accessorInfo({json,bin:packed},p.attributes.NORMAL);
 for(let i=0;i<tan.accessor.count;i++){
  if(Math.hypot(...[0,1,2].map(k=>readComponent(tan,i,k)))>.998)continue;
  const n=[0,1,2].map(k=>readComponent(nor,i,k)),a=Math.abs(n[0])<.8?[1,0,0]:[0,1,0];
  const dot=a.reduce((s,x,j)=>s+x*n[j],0),v=a.map((x,j)=>x-dot*n[j]),l=Math.hypot(...v);assert.ok(l>.01);
  v.forEach((x,j)=>tan.data.setFloat32(tan.offset+i*tan.stride+4*j,x/l,true));repaired++;
 }
}
// Remove only unreachable accessors/views left by the old weights sampler.
// Keep the exact bytes of every live image, morph, skin and animation buffer.
const accRefs=[],viewRefs=[];
function field(obj,k,list){if(Number.isInteger(obj?.[k]))list.push([obj,k]);}
for(const m of json.meshes)for(const p of m.primitives){
 field(p,'indices',accRefs);for(const attrs of [p.attributes,...(p.targets??[])])for(const k of Object.keys(attrs))field(attrs,k,accRefs);
}
for(const s of json.skins)field(s,'inverseBindMatrices',accRefs);
for(const anim of json.animations)for(const s of anim.samplers){field(s,'input',accRefs);field(s,'output',accRefs);}
function remap(arr,refs){const keep=[...new Set(refs.map(([o,k])=>o[k]))].sort((a,b)=>a-b),ids=new Map(keep.map((n,i)=>[n,i]));for(const [o,k]of refs)o[k]=ids.get(o[k]);return keep.map(i=>arr[i]);}
json.accessors=remap(json.accessors,accRefs);
for(const a of json.accessors){field(a,'bufferView',viewRefs);field(a.sparse?.indices,'bufferView',viewRefs);field(a.sparse?.values,'bufferView',viewRefs);}
for(const i of json.images)field(i,'bufferView',viewRefs);
json.bufferViews=remap(json.bufferViews,viewRefs);const output=[];let offset=0;
for(const v of json.bufferViews){const pad=(4-offset%4)%4;if(pad){output.push(Buffer.alloc(pad));offset+=pad;}const data=packed.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength);v.byteOffset=offset;output.push(data);offset+=data.length;}
json.buffers[0].byteLength=offset;writeGlb(file,{json,bin:Buffer.concat(output)});meta.tangentFallbacks=repaired;
meta.glbSHA256=createHash('sha256').update(readFileSync(file)).digest('hex');meta.embeddedFacialPerformances=json.animations.map(a=>a.name);
writeFileSync(metaPath,JSON.stringify(meta,null,2)+'\n');

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync } from 'node:fs';
import * as THREE from 'three';
import { readGlb, accessorInfo, readComponent } from '../lib/glb.mjs';
import { pngPixels } from './helpers/png-pixels.mjs';

const paths = {
  repa: new URL(process.env.REPA_QUALITY_TEST_ASSET ?? '../../public/models/player/repa-quality.glb', import.meta.url),
  remi: new URL(process.env.REMI_TEST_ASSET ?? '../../.local-review/20261116-limbs-rings/final/remi-rings.glb', import.meta.url),
};
const before = name => new URL((name === 'remi' ? process.env.REMI_BEFORE_TEST_ASSET : undefined) ?? `../../.local-review/20261116-limbs-rings/inputs/${name}-before.glb`, import.meta.url);
if (process.env.REMI_BEFORE_TEST_ASSET) assert.ok(existsSync(before('remi')), 'Explicit Remi colour baseline must exist');
function asset(path) {
  const d = readGlb(path), p = d.json.meshes[0].primitives[0];
  const a = Object.fromEntries(Object.entries(p.attributes).map(([k,v]) => [k,accessorInfo(d,v)]));
  const index = accessorInfo(d,p.indices), bones = d.json.skins[0].joints.map(i=>d.json.nodes[i].name);
  const texture = d.json.materials[p.material].pbrMetallicRoughness.baseColorTexture.index;
  const view = d.json.bufferViews[d.json.images[d.json.textures[texture].source].bufferView];
  const pixel = pngPixels(d.bin.subarray(view.byteOffset,view.byteOffset+view.byteLength));
  const position = i => new THREE.Vector3(...[0,1,2].map(c=>readComponent(a.POSITION,i,c)));
  const influence = (i,match) => [0,1,2,3].reduce((sum,c)=>sum+(match(bones[readComponent(a.JOINTS_0,i,c)])?readComponent(a.WEIGHTS_0,i,c):0),0);
  const color = ids => pixel(...[0,1].map(c=>ids.reduce((sum,i)=>sum+readComponent(a.TEXCOORD_0,i,c),0)/ids.length));
  return {d,a,index,position,influence,color};
}

for (const name of ['repa','remi']) test(`${name} has two substantial closed tail bands and an orange tip`,{skip:!existsSync(paths[name])},t=>{
  const m=asset(paths[name]),keys=new Map(),ids=[];
  for(let i=0;i<m.a.POSITION.accessor.count;i++){
    const key=m.position(i).toArray().map(v=>Math.round(v*1e5)).join(',');
    if(!keys.has(key))keys.set(key,keys.size);ids.push(keys.get(key));
  }
  const faces=[],edgeFaces=new Map();let totalArea=0,brownArea=0;
  for(let i=0;i<m.index.accessor.count;i+=3){
    const vs=[0,1,2].map(c=>readComponent(m.index,i+c,0));
    if(vs.some(v=>m.influence(v,n=>n.startsWith('tail'))<.55))continue;
    const points=vs.map(m.position),area=points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0])).length()/2;
    if(area<1e-9)continue;
    const [r,g,b]=m.color(vs),brown=r<180&&g<115&&b<90;
    const index=faces.length;faces.push({vs:vs.map(v=>ids[v]),area,brown,score:points.reduce((sum,p)=>sum+p.x+p.y,0)/3,color:[r,g,b]});
    totalArea+=area;if(brown)brownArea+=area;
    const v=faces[index].vs;
    for(const[x,y]of[[v[0],v[1]],[v[1],v[2]],[v[2],v[0]]]){
      const key=x<y?`${x}:${y}`:`${y}:${x}`;
      if(!edgeFaces.has(key))edgeFaces.set(key,[]);edgeFaces.get(key).push(index);
    }
  }
  const graph=faces.map(()=>new Set());
  for(const list of edgeFaces.values())for(const a of list)for(const b of list)if(a!==b&&faces[a].brown&&faces[b].brown)graph[a].add(b);
  const seen=new Set(),components=[];
  for(let seed=0;seed<faces.length;seed++){
    if(!faces[seed].brown||seen.has(seed))continue;
    const stack=[seed],component=new Set();seen.add(seed);
    while(stack.length){const i=stack.pop();component.add(i);for(const j of graph[i])if(!seen.has(j)){seen.add(j);stack.push(j);}}
    const area=[...component].reduce((sum,i)=>sum+faces[i].area,0);
    if(area>totalArea*.01)components.push({component,area});
  }
  assert.equal(components.length,2,'tail must have two brown rings, not disconnected patches');
  const boundaries=[];
  for(const {component} of components){
    const boundary=new Map();
    for(const[key,list]of edgeFaces){
      if(list.filter(i=>component.has(i)).length!==1)continue;
      const [a,b]=key.split(':').map(Number);if(!boundary.has(a))boundary.set(a,new Set());if(!boundary.has(b))boundary.set(b,new Set());boundary.get(a).add(b);boundary.get(b).add(a);
    }
    const visited=new Set();let loops=0;
    for(const seed of boundary.keys())if(!visited.has(seed)){
      const stack=[seed];visited.add(seed);let count=0;
      while(stack.length){const i=stack.pop();count++;for(const j of boundary.get(i))if(!visited.has(j)){visited.add(j);stack.push(j);}}
      if(count>6)loops++;
    }
    boundaries.push(loops);assert.equal(loops,2,'each ring needs two closed boundaries');
  }
  const tip=faces.slice().sort((a,b)=>b.score-a.score).slice(0,Math.max(10,Math.floor(faces.length*.035)));
  const orangeTip=tip.filter(f=>f.color[0]>195&&f.color[1]>90&&f.color[2]<100).length/tip.length;
  t.diagnostic(`${name}: brown surface ${(brownArea/totalArea*100).toFixed(1)}%, ring boundaries ${boundaries}, orange tip ${(orangeTip*100).toFixed(1)}%`);
  assert.ok(brownArea/totalArea>.30&&brownArea/totalArea<.55);
  assert.ok(orangeTip>.9);
});

test('tail painting preserves Repa body colors and both faces and soles',{skip:Object.keys(paths).some(n=>!existsSync(paths[n])||!existsSync(before(n)))},t=>{
  for(const name of ['repa','remi']){
    const a=asset(before(name)),b=asset(paths[name]);assert.equal(a.a.POSITION.accessor.count,b.a.POSITION.accessor.count);
    let count=0,max=0;
    for(let i=0;i<a.a.POSITION.accessor.count;i+=3){
      const protectedPart=name==='repa'?a.influence(i,n=>n.startsWith('tail'))<.001:a.influence(i,n=>n==='head')>.99||(a.position(i).y<.08&&a.influence(i,n=>n.startsWith('foot'))>.99);
      if(!protectedPart)continue;
      const x=a.color([i]),y=b.color([i]);count++;max=Math.max(max,...x.map((v,c)=>Math.abs(v-y[c])));
    }
    t.diagnostic(`${name}: ${count} protected color samples, largest channel delta ${max}`);
    assert.ok(count>1000);assert.ok(max<=3);
  }
});

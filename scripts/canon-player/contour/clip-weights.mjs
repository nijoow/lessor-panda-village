// Transfer the exact authored facial curves from the immutable v2 GLB.
// Used by detail/performance.mjs after the native v3 Blender export.
import {join} from 'node:path';
import {writeFileSync,readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {readGlb,accessorInfo,readComponent} from '../../lib/glb.mjs';
const [reference,directory,who]=process.argv.slice(2),d=readGlb(join(reference,who+'.glb')),j=d.json,meta=JSON.parse(readFileSync(join(directory,who+'-detail.json')));
const face=j.nodes.findIndex(n=>n.mesh!==undefined&&j.meshes[n.mesh].extras?.targetNames);assert.deepEqual(j.meshes[j.nodes[face].mesh].extras.targetNames,meta.morphs);
const perf={};
for (const a of j.animations){
 const ch=a.channels.find(c=>c.target.path==='weights'&&c.target.node===face);assert.ok(ch);
 const s=a.samplers[ch.sampler];assert.equal(s.interpolation??'LINEAR','LINEAR');
 const input=accessorInfo(d,s.input),vals=accessorInfo(d,s.output);assert.equal(vals.accessor.count,input.accessor.count*meta.morphs.length);
 perf[a.name]=Array.from({length:input.accessor.count},(_,i)=>[readComponent(input,i,0),meta.morphs.map((_,k)=>readComponent(vals,i*meta.morphs.length+k,0))]);
}
assert.equal(Object.keys(perf).length,9);writeFileSync(join(directory,who+'-performance.json'),JSON.stringify(perf));

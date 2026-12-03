import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync } from 'node:fs';
import { readGlb } from '../lib/glb.mjs';
const before=new URL('../../.local-review/neutral-v2-tail-color-review.glb',import.meta.url),after=new URL('../../.local-review/neutral-v2-tail-color-finish.glb',import.meta.url);
test('boundary finish changes only the embedded base-color image, preserving every mesh, rig and animation byte',{skip:!existsSync(after)},()=>{
 const a=readGlb(before),b=readGlb(after);for(const k of ['nodes','meshes','skins','animations','accessors','materials','textures','images'])assert.deepEqual(b.json[k],a.json[k],k);
 assert.equal(a.json.bufferViews.length,b.json.bufferViews.length);const ti=a.json.materials[0].pbrMetallicRoughness.baseColorTexture.index,ii=a.json.textures[ti].source,imageView=a.json.images[ii].bufferView;let preserved=0;
 for(let i=0;i<a.json.bufferViews.length;i++){const x=a.json.bufferViews[i],y=b.json.bufferViews[i],old=a.bin.subarray(x.byteOffset??0,(x.byteOffset??0)+x.byteLength),fresh=b.bin.subarray(y.byteOffset??0,(y.byteOffset??0)+y.byteLength);if(i===imageView)assert.notDeepEqual(fresh,old);else{assert.deepEqual(fresh,old,`bufferView ${i}`);preserved++;}}
 assert.ok(preserved>20);
});

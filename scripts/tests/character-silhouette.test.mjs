import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { readGlb, encodeGlb } from '../lib/glb.mjs';

const paths = {
  repa: new URL(process.env.REPA_QUALITY_TEST_ASSET ?? '../../public/models/player/repa-quality.glb', import.meta.url),
  remi: new URL(process.env.REMI_TEST_ASSET ?? '../../.local-review/20261116-limbs-rings/final/remi-rings.glb', import.meta.url),
};
const baseline = name => new URL(`../../.local-review/20261116-silhouette/inputs/${name}-before.glb`, import.meta.url);
const skip = Object.entries(paths).some(([name, path]) => !existsSync(path) || !existsSync(baseline(name)));

async function load(path) {
  const d = readGlb(path), json = structuredClone(d.json);
  delete json.images; delete json.materials; delete json.textures;
  for (const m of json.meshes) for (const p of m.primitives) delete p.material;
  const bytes = encodeGlb({ json, bin: d.bin });
  const g = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
  let mesh; g.scene.traverse(o => { if (o.isSkinnedMesh) mesh = o; });
  const mixer = new THREE.AnimationMixer(g.scene);
  const sample = (name, phase) => {
    mixer.stopAllAction(); const clip = g.animations.find(c => c.name === name);
    const action = mixer.clipAction(clip).reset().setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true; action.play(); mixer.setTime(clip.duration * phase);
    g.scene.updateMatrixWorld(true); mesh.skeleton.update();
  };
  return { g, mesh, sample };
}

const influence = (mesh, i, match) => {
  const w = mesh.geometry.attributes.skinWeight, j = mesh.geometry.attributes.skinIndex;
  let result = 0;
  for (let c = 0; c < 4; c++) if (match(mesh.skeleton.bones[j.getComponent(i, c)].name)) result += w.getComponent(i, c);
  return result;
};

test('both sculpts preserve the face while Repa gains distinct paws and narrower calves', { skip }, async t => {
  for (const name of ['repa', 'remi']) {
    const a = await load(baseline(name)), b = await load(paths[name]);
    const pa = a.mesh.geometry.attributes.position, pb = b.mesh.geometry.attributes.position;
    assert.equal(pa.count, pb.count);
    let head = 0, faceDelta = 0, lift = 0, count = 0, beforeWidth = 0, afterWidth = 0;
    for (let i = 0; i < pa.count; i++) {
      if (influence(a.mesh, i, n => n === 'head') > .9) {
        head++; faceDelta = Math.max(faceDelta, Math.hypot(...[0, 1, 2].map(c => pa.getComponent(i, c) - pb.getComponent(i, c))));
      }
      if (name === 'repa' && pa.getY(i) > .15 && pa.getY(i) < .23 && influence(a.mesh, i, n => n.startsWith('foot')) > .6) {
        lift += pb.getY(i) - pa.getY(i); count++;
        beforeWidth += Math.abs(Math.abs(pa.getX(i)) - .35);
        afterWidth += Math.abs(Math.abs(pb.getX(i)) - .35);
      }
    }
    assert.ok(head > 3000); assert.ok(faceDelta < 1e-5, `${name} face drift`);
    if (name === 'repa') {
      assert.ok(count > 50); assert.ok(lift / count > .035);
      assert.ok(afterWidth < beforeWidth * .97);
      t.diagnostic(`Repa paw upper surface raised ${(lift / count).toFixed(4)} units; face delta ${faceDelta}`);
    }
  }
});

test('Remi relaxes its palms in locomotion without detaching wrists or snapping loops', { skip }, async t => {
  const before = await load(baseline('remi')), after = await load(paths.remi);
  const front = r => {
    const bone = r.mesh.skeleton.bones.find(b => b.name === 'handR');
    const index = r.mesh.skeleton.bones.indexOf(bone);
    const skin = bone.matrixWorld.clone().multiply(r.mesh.skeleton.boneInverses[index]);
    return new THREE.Vector3(0, 0, 1).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(skin)).z;
  };
  for (const clip of ['RemiIdle', 'RemiWalk', 'RemiRun']) {
    let oldFront = 0, newFront = 0;
    for (let k = 0; k < 40; k++) {
      before.sample(clip, k / 40); after.sample(clip, k / 40);
      oldFront += front(before); newFront += front(after);
      for (const side of ['L', 'R']) {
        const hand = after.g.scene.getObjectByName('hand' + side), fore = after.g.scene.getObjectByName('forearm' + side);
        assert.ok(hand.getWorldPosition(new THREE.Vector3()).distanceTo(fore.getWorldPosition(new THREE.Vector3())) < .205, `${clip} detached wrist`);
      }
    }
    t.diagnostic(`${clip}: mean palm facing forwards ${(oldFront / 40).toFixed(3)} -> ${(newFront / 40).toFixed(3)}`);
    assert.ok(newFront / 40 < oldFront / 40 - .3);
    after.sample(clip, 0);
    const start = Array.from({ length: after.mesh.geometry.attributes.position.count }, (_, i) => after.mesh.getVertexPosition(i, new THREE.Vector3()));
    after.sample(clip, 1);
    for (let i = 0; i < start.length; i += 5) assert.ok(start[i].distanceTo(after.mesh.getVertexPosition(i, new THREE.Vector3())) < .002);
  }
});


test('Remi joint collars reduce severe stretching on the same mesh edges',{skip:skip||!existsSync(new URL('../../.local-review/20261116-limbs-rings/inputs/remi-before.glb',import.meta.url))},async t=>{
  const a=await load(new URL('../../.local-review/20261116-limbs-rings/inputs/remi-before.glb',import.meta.url)),b=await load(paths.remi);
  const pa=a.mesh.geometry.attributes.position,pb=b.mesh.geometry.attributes.position,index=a.mesh.geometry.index;
  assert.equal(pa.count,pb.count);const edges=[],seen=new Set();
  const region=i=>influence(a.mesh,i,n=>/^(arm|forearm|hand)/.test(n))>.5?'arm':influence(a.mesh,i,n=>/^(leg|shin)/.test(n))>.4&&pa.getY(i)>.2?'leg':null;
  const regions=Array.from({length:pa.count},(_,i)=>region(i));
  for(let k=0;k<index.count;k+=3){const vs=[0,1,2].map(i=>index.getX(k+i));for(const[x,y]of[[vs[0],vs[1]],[vs[1],vs[2]],[vs[2],vs[0]]]){
    if(!regions[x]||regions[x]!==regions[y])continue;const key=x<y?`${x}:${y}`:`${y}:${x}`;if(seen.has(key))continue;seen.add(key);
    const oldLength=new THREE.Vector3().fromBufferAttribute(pa,x).distanceTo(new THREE.Vector3().fromBufferAttribute(pa,y));
    if(oldLength<.015||oldLength>.12)continue;
    const newLength=new THREE.Vector3().fromBufferAttribute(pb,x).distanceTo(new THREE.Vector3().fromBufferAttribute(pb,y));
    assert.ok(newLength>1e-5);edges.push([x,y,oldLength,newLength]);
  }}
  assert.ok(edges.length>5000);
  for(const clip of ['RemiWalk','RemiRun','RemiWave']){
    const extremes=[0,0];
    for(let f=0;f<24;f++)for(const[r,m]of[a,b].entries()){
      m.sample(clip,f/24);const points=Array.from({length:pa.count},(_,i)=>m.mesh.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(m.mesh.matrixWorld));
      for(const[x,y,oldLength,newLength]of edges){const ratio=points[x].distanceTo(points[y])/(r?newLength:oldLength);if(ratio<.25||ratio>3)extremes[r]++;}
    }
    t.diagnostic(`${clip}: severe edge deformations ${extremes[0]} -> ${extremes[1]} over ${edges.length*24} identical samples`);
    assert.ok(extremes[1]<extremes[0]*.4,`${clip} joint distortion regressed`);
  }
});

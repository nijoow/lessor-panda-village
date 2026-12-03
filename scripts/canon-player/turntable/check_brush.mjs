// Measure the exported animated brush in Three.js, including the distance mesh.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {Vector3,AnimationMixer} from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {readGlb,encodeGlb} from '../../lib/glb.mjs';

const [hero,distance,reportFile]=process.argv.slice(2);
const report={};
for (const [tier,directory] of [['hero',hero],['distance',distance]]) {
  for (const who of ['Repa','Remi']) {
    const file=join(directory,who+'.glb');
    const doc=readGlb(file);
    // Texture loading uses the browser. The geometry, bind matrices, UVs and
    // actual animation accessors used below are unmodified.
    delete doc.json.materials;
    delete doc.json.textures;
    delete doc.json.images;
    for (const mesh of doc.json.meshes) for (const primitive of mesh.primitives) delete primitive.material;
    const bytes=encodeGlb(doc);
    const model=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
    const mixer=new AnimationMixer(model.scene);
    let body;
    model.scene.traverse(o=>{ if (o.isSkinnedMesh && !o.morphTargetDictionary) body=o; });
    const uv=body.geometry.attributes.uv,tail=[];
    for (let i=0;i<uv.count;i++) {
      const x=uv.getX(i)*2048,y=uv.getY(i)*2048;
      if (x>=975 && x<=2040 && y>=1163 && y<=1469) tail.push(i);
    }
    assert.ok(tail.length>300);
    const sample=new Vector3(),clips={};
    for (const clip of model.animations) {
      mixer.stopAllAction();
      mixer.clipAction(clip).reset().play();
      let lowest=Infinity;
      for (let k=0;k<96;k++) {
        mixer.setTime(clip.duration*k/96);
        model.scene.updateMatrixWorld(true);
        body.skeleton.update();
        for (const i of tail) lowest=Math.min(lowest,body.localToWorld(body.getVertexPosition(i,sample)).y);
      }
      assert.ok(lowest>0,who+' '+tier+' '+clip.name+' crosses the floor');
      clips[clip.name]=+lowest.toFixed(5);
    }
    report[tier+'-'+who]={bytes:readFileSync(file).length,tailVertices:tail.length,samplesPerClip:96,clips};
  }
}
writeFileSync(reportFile,JSON.stringify(report,null,2)+'\n');

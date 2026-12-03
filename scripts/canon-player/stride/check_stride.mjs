// Verify the exported animation on the real game clock with root translation.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {AnimationMixer,Vector3,Quaternion} from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {readGlb,encodeGlb} from '../../lib/glb.mjs';

const [dir,out,baselineFlag]=process.argv.slice(2);
const baseline=baselineFlag==='--baseline';
const cfg=JSON.parse(readFileSync(new URL('../../../src/constants/playerStride.json',import.meta.url)));
const report={};
const avg=a=>a.reduce((x,y)=>x+y,0)/a.length;
const rms=a=>Math.sqrt(avg(a.map(x=>x*x)));
const round=x=>+x.toFixed(5);
const correlation=(a,b)=>{
  const x=avg(a),y=avg(b);
  return avg(a.map((v,i)=>(v-x)*(b[i]-y)))/(rms(a.map(v=>v-x))*rms(b.map(v=>v-y)));
};
for(const who of ['Repa','Remi']){
  const glb=readGlb(join(dir,who+'.glb'));
  delete glb.json.images;delete glb.json.textures;delete glb.json.materials;
  for(const mesh of glb.json.meshes)for(const p of mesh.primitives)delete p.material;
  const bytes=encodeGlb(glb);
  const model=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
  const mixer=new AnimationMixer(model.scene);
  let body;
  model.scene.traverse(o=>{if(o.isSkinnedMesh&&!o.morphTargetDictionary)body=o;});
  const pos=body.geometry.attributes.position,foot={L:[],R:[]};
  for(let i=0;i<pos.count;i++)if(pos.getY(i)<.22&&Math.abs(pos.getX(i))>.08)foot[pos.getX(i)>0?'R':'L'].push(i);
  const v=new Vector3(),get=(name)=>body.skeleton.bones.find(b=>b.name===name);
  const spine=get('spine'),bind=body.skeleton.boneInverses[body.skeleton.bones.indexOf(spine)].clone().invert();
  const bindRotation=new Quaternion().setFromRotationMatrix(bind);
  const result={};
  for(const kind of ['Walk','Run']){
    const clip=model.animations.find(a=>a.name===who+kind);
    mixer.stopAllAction();mixer.clipAction(clip).reset().play();
    const {speed,frames,stance}=cfg[kind.toLowerCase()];
    if(!baseline)assert.ok(Math.abs(clip.duration-frames/100)<.0001);
    const duty=baseline?(kind==='Walk'?.50:.28):stance;
    const count=168,dt=clip.duration/count,slip=[],hands=[],feet=[],leans=[],hip=[];
    let doubles=0,air=0,lowest=9,highest=0,maxSupportError=0,maxLoopError=0;
    const previous={};
    for(let k=0;k<=count;k++){
      const phase=k/count;
      mixer.setTime(clip.duration*phase);
      model.scene.updateMatrixWorld(true);body.skeleton.update();
      const locations={};
      for(const side of ['R','L']){
        const points=foot[side].map(i=>{
          body.localToWorld(body.getVertexPosition(i,v));return [v.x,v.y,v.z+speed*dt*k];
        });
        let low=Infinity,where;
        for(const [index,p]of points.entries())if(p[1]<low){low=p[1];where=index;}
        const local=(phase+(side==='L'?.5:0))%1;
        if(k>0&&local>1/count&&local<duty-1/count){
          const old=previous[side][where],next=points[where];
          slip.push(Math.hypot(next[0]-old[0],next[2]-old[2])/dt);
          maxSupportError=Math.max(maxSupportError,Math.abs(low-.002));
        }
        previous[side]=points;locations[side]=low;
        lowest=Math.min(lowest,low);highest=Math.max(highest,low);
      }
      if(k===count)break;
      if(locations.L<.006&&locations.R<.006)doubles++;
      if(locations.L>.012&&locations.R>.012)air++;
      const joint=n=>get(n).getWorldPosition(new Vector3());
      hands.push(joint('pawR').z-joint('pawL').z);feet.push(joint('footR').z-joint('footL').z);
      hip.push(joint('pelvis').y);
      const up=new Vector3(0,1,0).applyQuaternion(spine.getWorldQuaternion(new Quaternion()).multiply(bindRotation.clone().invert()));
      leans.push(Math.atan2(up.z,up.y)*180/Math.PI);
    }
    for(const track of clip.tracks){
      const n=track.getValueSize(),a=Array.from(track.values.slice(0,n)),b=Array.from(track.values.slice(-n));
      const norm=(v)=>Math.hypot(...v);
      const err=norm(a.map((x,j)=>x-b[j]));
      maxLoopError=Math.max(maxLoopError,track.name.endsWith('.quaternion')?Math.min(err,norm(a.map((x,j)=>x+b[j]))):err);
    }
    const m={duration:round(clip.duration),stepsPerSecond:round(2/clip.duration),
      flightFraction:round(air/count),doubleSupportFraction:round(doubles/count),minFootY:round(lowest),
      swingClearance:round(highest),maxStanceHeightError:round(maxSupportError),
      groundSpeedErrorRMS:round(rms(slip)),maxGroundSpeedError:round(Math.max(...slip)),
      armFootCorrelation:round(correlation(hands,feet)),meanSpineForwardDegrees:round(avg(leans)),
      pelvisTravelY:round(Math.max(...hip)-Math.min(...hip)),cycleEndpointError:round(maxLoopError)};
    result[kind]=m;
  }
  report[who]=result;
}
writeFileSync(out,JSON.stringify(report,null,2)+'\n');console.log(report);
if(!baseline)for(const who of Object.keys(report)){
 const {Walk,Run}=report[who];
 assert.ok(Walk.doubleSupportFraction>.055 && Walk.flightFraction===0);
 assert.ok(Run.flightFraction>.12 && Run.doubleSupportFraction===0);
 assert.ok(Run.meanSpineForwardDegrees>Walk.meanSpineForwardDegrees+7);
 for(const m of [Walk,Run]){
   assert.ok(m.minFootY>-.005 && m.maxStanceHeightError<.012);
   assert.ok(m.groundSpeedErrorRMS<.11 && m.maxGroundSpeedError<.32);
   assert.ok(m.armFootCorrelation<-.65 && m.cycleEndpointError<.0005);
 }
}

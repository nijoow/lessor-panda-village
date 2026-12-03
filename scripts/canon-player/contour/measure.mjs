// Horizontal sections of the head mesh in bind space. Front and three-quarter
// rays use the same angles as the portrait renderer. Ears and ribbon excluded.
import {readGlb,accessorInfo,readComponent} from '../../lib/glb.mjs';
import {join} from 'node:path';
import {writeFileSync} from 'node:fs';
const [v2,v3,output]=process.argv.slice(2);
function geometry(dir,who){
 const d=readGlb(join(dir,who+'.glb')),j=d.json;
 const m=j.meshes.find(m=>m.extras?.targetNames?.includes('JawOpen'));
 const prim=m.primitives[0],p=accessorInfo(d,prim.attributes.POSITION),index=accessorInfo(d,prim.indices);
 const vertex=Array.from({length:p.accessor.count},(_,i)=>[0,1,2].map(q=>readComponent(p,i,q)));
 const edges=new Map();
 for(let i=0;i<index.accessor.count;i+=3){
  const tri=[0,1,2].map(k=>readComponent(index,i+k,0));
  for(let k=0;k<3;k++){const a=tri[k],b=tri[(k+1)%3];if(a===b)continue;
   const key=Math.min(a,b)*p.accessor.count+Math.max(a,b);
   if(!edges.has(key))edges.set(key,[vertex[a],vertex[b]]);
  }
 }
 return [...edges.values()];
}
function intersections(edges,axis,at){
 const out=[];for(const [a,b]of edges){
  const d=b[axis]-a[axis];if(Math.abs(d)<1e-10)continue;
  const t=(at-a[axis])/d;if(t<0||t>1)continue;
  out.push(a.map((v,i)=>v+t*(b[i]-v)));
 }return out;
}
function measure(dir,who){
 const e=geometry(dir,who),yaws=[0,Math.atan2(4.35,8)],result={};
 for(const [label,at]of [['jaw',1.40],['lowerCheek',1.48],['cheek',1.72],['temple',2.04]]){
  const pts=intersections(e,1,at);
  result[label]=Object.fromEntries(yaws.map((a,idx)=>{const v=pts.map(([x,,z])=>x*Math.cos(a)-z*Math.sin(a));return [idx?'threeQuarter':'front',Math.max(...v)-Math.min(...v)];}));
 }
 const pts=[];for(let j=0;j<=196;j++){const x=-.34+j*.0035;pts.push(Math.max(...intersections(e,0,x).map(p=>p[1])));}
 // Prominence above the shallower of two adjacent valleys, with fixed search
 // radius 0.0875 model units. This describes visible tuft relief (not skull height).
 let max=0;for(let i=25;i<pts.length-25;i++){
  if(pts[i]<pts[i-1]||pts[i]<pts[i+1])continue;
  max=Math.max(max,pts[i]-Math.max(Math.min(...pts.slice(i-25,i)),Math.min(...pts.slice(i+1,i+26))));
 }
 result.crownLocalProminence=max;return result;
}
const report={};for(const name of ['Repa','Remi'])report[name]={before:measure(v2,name),after:measure(v3,name)};
writeFileSync(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));

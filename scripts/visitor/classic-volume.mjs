// Diffuse only the lower-body influences along the new skin. Opposite legs
// meet at a pelvis-driven arch. Keep rigid sole samples and the tail intact.
import { MathUtils } from "three";

export function blendHaunchWeights(mesh, hips, hind) {
  const { position, joints, weights, indices } = mesh;
  const links = Array.from({ length: position.length/3 }, () => new Set());
  for (let i=0; i<indices.length; i+=3) {
    for (let j=0; j<3; j++) {
      const a = indices[i+j], b = indices[i+(j+1)%3];
      links[a].add(b);
      links[b].add(a);
    }
  }
  const mask = [], xyz = (i,k) => position[3*i+k];
  const bones = i => [hips, ...hind[Number(xyz(i,0)>0)]];
  const rows = links.map((_,i) => {
    const row = [0,0,0,0], ids = bones(i);
    let eligible = true;
    for (let j=0; j<4; j++) {
      const w = weights[4*i+j], slot = ids.indexOf(joints[4*i+j]);
      if (slot < 0 && w > 0) eligible = false;
      row[Math.max(slot,0)] += w;
    }
    if (eligible && xyz(i,1) > .18 && xyz(i,1)<.61) mask.push(i);
    return row;
  });
  for (let pass=0; pass<11; pass++) {
    const next = [];
    for (const i of mask) {
      const y = xyz(i,1);
      const t = .64*MathUtils.smoothstep(y,.18,.245)*(1-MathUtils.smoothstep(y,.51,.61));
      const mean = [0,0,0,0];
      let sum = 0;
      for (const j of links[i]) {
        const w = 1 / Math.max(.01, Math.hypot(xyz(i,0)-xyz(j,0),xyz(i,1)-xyz(j,1),xyz(i,2)-xyz(j,2)));
        sum += w;
        if (xyz(i,0)*xyz(j,0)<0) mean[0] += w;
        else for(let k=0; k<4; k++) mean[k] += w*rows[j][k];
      }
      next.push(rows[i].map((v,k)=>MathUtils.lerp(v,mean[k]/sum,t)));
    }
    mask.forEach((i,k)=>{ rows[i]=next[k]; });
  }
  for (const i of mask) {
    const ids = bones(i);
    const values = rows[i].map((v,k)=>[ids[k], v<.0001 ? 0 : v]).sort((a,b)=>b[1]-a[1]);
    const sum = values.reduce((s,v)=>s+v[1],0);
    values.forEach(([id,w],j)=>{ joints[4*i+j]=w?id:0;weights[4*i+j]=w/sum; });
  }
}

// Transport support across the welded shoulder rather than letting one
// row take all the stretch when a bent forearm swings past the flank.
export function blendShoulders(mesh, hips, spine, sleeves) {
  const { position, joints, weights, indices } = mesh;
  const links = Array.from({length:position.length/3},()=>new Set());
  for (let i=0;i<indices.length;i+=3) {
    for(let k=0;k<3;k++){
      const a=indices[i+k], b=indices[i+(k+1)%3];
      links[a].add(b);
      links[b].add(a);
    }
  }
  const mask=[];
  const bones=i=>[hips,spine,...sleeves[Number(position[3*i]>0)]];
  const rows=links.map((_,i)=>{
    const ids=bones(i), row=ids.map(()=>0);
    for(let j=0;j<4;j++){
      const slot=ids.indexOf(joints[4*i+j]);
      row[slot<0?0:slot]+=weights[4*i+j];
    }
    const x=Math.abs(position[3*i]), y=position[3*i+1], z=position[3*i+2];
    if (x>.315 && x<.855 && y>.76 && z>-.23) mask.push(i);
    return row;
  });
  for(let pass=0;pass<5;pass++){
    const next=mask.map(i=>{
      const x=Math.abs(position[3*i]), y=position[3*i+1];
      const s=.63*MathUtils.smoothstep(x,.315,.48)*(1-MathUtils.smoothstep(x,.66,.855))*MathUtils.smoothstep(y,.76,.848);
      const sum=rows[i].map(()=>0);
      let total=0;
      for(const j of links[i]){
        const w=1/Math.max(.01,Math.hypot(...[0,1,2].map(k=>position[3*i+k]-position[3*j+k])));
        total+=w;
        rows[j].forEach((v,k)=>{sum[k]+=v*w;});
      }
      return rows[i].map((v,k)=>MathUtils.lerp(v,sum[k]/total,s));
    });
    mask.forEach((i,k)=>{rows[i]=next[k];});
  }
  for(const i of mask){
    const ids=bones(i);
    const row=rows[i].map((v,k)=>[v<.0001?0:v,ids[k]]).sort((a,b)=>b[0]-a[0]).slice(0,4);
    const sum=row.reduce((s,[v])=>s+v,0);
    row.forEach(([w,j],k)=>{joints[i*4+k]=w?j:0;weights[i*4+k]=w/sum;});
  }
}

// Blend the transition between the front loft and the tops of the thighs.
// Smooth depth and shading together on the dense source skin. Holding X/Y
// fixes the frontal outline, toe clearance and the opening between the legs.
export function fairLowerBelly(mesh) {
  const points = [], radius = .082;
  const ramp = (a,b,x) => MathUtils.smoothstep(x,a,b);
  for (let i=0; i<mesh.position.length; i+=3) {
    const [x,y,z] = mesh.position.slice(i,i+3);
    if (y<.29 || y>.96 || z<.005 || Math.abs(x)>.52) continue;
    const n = mesh.normal.slice(i,i+3);
    if (n[2] <= 0) continue;
    points.push({ i,x,y,z,n });
  }
  for (const a of points) {
    const amount = ramp(.39,.515,a.y)*(1-ramp(.71,.857,a.y))*
      ramp(.03,.15,a.z)*(1-ramp(.37,.49,Math.abs(a.x)));
    if (!amount) continue;
    let total=0, depth=0;
    const normal=[0,0,0];
    for (const b of points) {
      const distance = (a.x-b.x)**2 + (a.y-b.y)**2 + .40*(a.z-b.z)**2;
      if (distance > 9*radius**2) continue;
      const weight = Math.exp(-.5*distance/(radius*radius))*b.n[2];
      total += weight;
      depth += weight*b.z;
      for (let k=0; k<3; k++) normal[k] += weight*b.n[k];
    }
    mesh.position[a.i+2] = MathUtils.lerp(a.z,depth/total,amount*.80);
    const n = a.n.map((v,k)=>MathUtils.lerp(v,normal[k]/total,amount));
    const length = Math.hypot(...n);
    for (let k=0; k<3; k++) mesh.normal[a.i+k] = n[k]/length;
  }
}

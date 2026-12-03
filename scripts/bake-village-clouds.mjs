// Bake sunlight scattering through a sculpted density grid. Both atlas rows depict
// the same masses: a view near the horizon and another from below the cloud.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { writeFileAtomic } from "./lib/glb.mjs";

const require = createRequire(createRequire(import.meta.url).resolve("next"));
const sharp = require("sharp");
const banks = [
  // x, y, z, width, height, depth, density. Broad base with a rising left tower.
  [[-0.10,-0.24,0,1.7,.28,.62,1],[-.61,.05,.04,.68,.65,.52,1.1],[-.36,.51,-.1,.50,.53,.43,1.2],
    [.21,.20,-.10,.65,.62,.52,1],[.75,-.01,.13,.57,.43,.46,1],[-1.22,-.09,.1,.43,.34,.34,.86],
    [.06,.05,.51,.31,.27,.23,.92],[-.33,.52,.22,.24,.27,.23,.94],[-.87,.15,.38,.29,.27,.27,.95],[.55,.17,.31,.25,.21,.20,.91],[.29,-.13,.43,.40,.33,.30,.9],[-.66,-.19,.43,.52,.26,.22,.8],[1.36,-.24,-.1,.66,.13,.26,.65]],
  // Wind-stretched sheet and torn, trailing streamers.
  [[-.08,-.07,0,1.42,.25,.54,1],[-.64,.04,.1,.64,.31,.45,1],[-.02,.17,-.03,.49,.35,.36,1],
    [.45,.16,.09,.57,.24,.37,.96],[1.02,.02,-.12,.75,.15,.33,.85],[-1.35,-.16,.13,.52,.15,.21,.68],
    [1.38,.12,-.07,.45,.08,.16,.55],[.92,-.24,.15,.74,.08,.20,.58],[-.75,-.28,.12,.47,.07,.12,.48]],
  // A low bank with a gap and a rounded, sunlit shoulder on the right.
  [[-.02,-.24,-.08,1.62,.23,.46,.95],[-.89,-.02,.04,.70,.40,.39,1],[-1.26,.13,-.05,.33,.29,.29,.9],
    [-.43,.02,.1,.53,.34,.41,.95],[.30,.10,-.13,.45,.42,.36,1],[.66,.31,0,.53,.54,.49,1.1],
    [1.05,.03,.12,.44,.39,.44,1],[1.43,-.20,.02,.43,.15,.25,.70],[.43,.27,.32,.25,.28,.23,.90],[.84,.22,.35,.22,.20,.20,.96],[-.91,-.01,.30,.30,.25,.27,.85],[.34,-.16,.4,.42,.24,.24,.90]],
];
const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const mix = (a,b,t) => a + (b-a)*t;
const smooth = t => t*t*(3-2*t);
const perm = new Uint8Array(256);
let seed = 35111;
for (let i=0; i<256; i++) {
  seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
  perm[i] = seed >>> 24;
}
function noise(x,y,z) {
  const ix=Math.floor(x), iy=Math.floor(y), iz=Math.floor(z);
  const fx=smooth(x-ix), fy=smooth(y-iy), fz=smooth(z-iz);
  const at=(a,b,c)=>perm[(a+perm[(b+perm[c&255])&255])&255]/255;
  const row=(b,c)=>mix(at(ix,b,c),at(ix+1,b,c),fx);
  return mix(mix(row(iy,iz),row(iy+1,iz),fy),mix(row(iy,iz+1),row(iy+1,iz+1),fy),fz)-.5;
}

const nx=124, ny=80, nz=54, step=.038;
function sample(field,x,y,z) {
  const u=x/step+nx/2, v=y/step+ny/2, w=z/step+nz/2;
  if(u<0||v<0||w<0||u>=nx-1||v>=ny-1||w>=nz-1) return 0;
  const i=Math.floor(u), j=Math.floor(v), k=Math.floor(w), offset=(k*ny+j)*nx+i;
  const row=o=>mix(field[o],field[o+1],u-i);
  const slice=o=>mix(row(o),row(o+nx),v-j);
  return mix(slice(offset),slice(offset+nx*ny),w-k);
}

function makeVolume(lobes,index) {
  const density=new Float32Array(nx*ny*nz), sunlight=new Float32Array(density.length);
  for(let k=0;k<nz;k++) for(let j=0;j<ny;j++) for(let i=0;i<nx;i++) {
    const x=(i-nx/2)*step, y=(j-ny/2)*step, z=(k-nz/2)*step;
    if(Math.abs(x)>2.13 || y<-.76 || y>1.30 || Math.abs(z)>.90) continue;
    // Displace the entire surface coherently so that each billow grows into its neighbour.
    const a=noise(x*3+index*11,y*3,z*3), b=noise(x*6.4,y*6.4+5,z*6.4);
    const curl=noise(x*2.1+7,y*2.1,z*2.1);
    const warp=.65*a+.36*b+.22*noise(x*12+curl*2,y*12,z*12)+.09*noise(x*25,y*25,z*25);
    let d=0;
    for(const [cx,cy,cz,rx,ry,rz,weight] of lobes){
      const r=((x-cx)/rx)**2+((y-cy)/ry)**2+((z-cz)/rz)**2;
      d+=weight*Math.max(0,1-r+warp)*1.9;
    }
    density[(k*ny+j)*nx+i]=clamp(d,0,2.4);
  }
  for(let k=0;k<nz;k++) for(let j=0;j<ny;j++) for(let i=0;i<nx;i++){
    const idx=(k*ny+j)*nx+i;
    if(density[idx]<=0) continue;
    const x=(i-nx/2)*step,y=(j-ny/2)*step,z=(k-nz/2)*step;
    let depth=0;
    for(let t=.05;t<2.0;t+=.10) depth+=sample(density,x-.52*t,y+.76*t,z+.39*t)*.1;
    sunlight[idx]=Math.exp(-depth*3.6);
  }
  return { density, sunlight };
}

const width=320,height=180,cols=banks.length;
const pixels=Buffer.alloc(width*cols*height*2*4);
for(const [col,lobes] of banks.entries()){
  const {density,sunlight}=makeVolume(lobes,col);
  for(const [row,pitch] of [.08,1.10].entries()) {
    const c=Math.cos(pitch),s=Math.sin(pitch);
    for(let j=0;j<height;j++) for(let i=0;i<width;i++){
      const x=(i+.5-width/2)*4.55/width, up=(height/2-j-.5)*2.56/height;
      let coverage=0,light=0;
      for(let t=1.54;t>=-1.54;t-=step){
        const y=up*c-t*s,z=up*s+t*c;
        const d=sample(density,x,y,z);
        if(d<=0) continue;
        const weight=(1-coverage)*(1-Math.exp(-d*step*6.4));
        const scattered=.77*sample(sunlight,x,y,z)+.23*clamp((y+.55)/1.55);
        light+=weight*scattered;
        coverage+=weight;
        if(coverage>.997) break;
      }
      const o=((row*height+j)*width*cols+col*width+i)*4;
      const shade=Math.round(255*clamp(light/Math.max(.001,coverage)));
      pixels[o]=pixels[o+1]=pixels[o+2]=shade;
      pixels[o+3]=Math.round(255*clamp(coverage));
    }
  }
}
const file=fileURLToPath(new URL("../public/textures/sky/cloud-banks.webp",import.meta.url));
const encoded=await sharp(pixels,{raw:{width:width*cols,height:height*2,channels:4}})
  .webp({quality:92,alphaQuality:98,effort:6}).toBuffer();
writeFileAtomic(file,encoded);
console.log(`Three cloud banks, two viewing angles, ${encoded.length} bytes`);

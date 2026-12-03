// Optional game-distance export. Preserve the entire keyed face, including
// target order and authored deltas. Simplify only the unkeyed coat; downsize
// texture images, not shader features. No extra runtime decoder is required.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
const req=createRequire(import.meta.url),cli=createRequire(req.resolve('@gltf-transform/cli'));
const {NodeIO}=cli('@gltf-transform/core'),{ALL_EXTENSIONS}=cli('@gltf-transform/extensions');
const {weld,simplifyPrimitive,prune,dedup,sparse}=cli('@gltf-transform/functions'),sharp=cli('sharp');
const {MeshoptSimplifier}=await import(cli.resolve('meshoptimizer'));await MeshoptSimplifier.ready;
const [src,out]=process.argv.slice(2);await mkdir(out,{recursive:true});
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);const report={};
for(const who of ['Repa','Remi']){
 const d=await io.read(join(src,who+'.glb'));const root=d.getRoot();
 const tris=()=>root.listMeshes().flatMap(m=>m.listPrimitives()).reduce((sum,p)=>sum+p.getIndices().getCount()/3,0);
 const before=tris();await d.transform(weld({overwrite:false}));
 for(const m of root.listMeshes())for(const p of m.listPrimitives())if(!p.listTargets().length)simplifyPrimitive(p,{simplifier:MeshoptSimplifier,ratio:.41,error:.0035,lockBorder:true});
 for(const tex of root.listTextures()){
  const [w,h]=tex.getSize();const data=await sharp(tex.getImage()).resize(Math.round(w/2),Math.round(h/2)).png({compressionLevel:9}).toBuffer();tex.setImage(new Uint8Array(data));tex.setMimeType('image/png');
 }
 await d.transform(prune({keepLeaves:true,keepAttributes:true}),dedup(),sparse());
 await io.write(join(out,who+'.glb'),d);report[who]={highTriangles:before,distanceTriangles:tris(),faceTopology:'retained'};
}
await writeFile(join(out,'distance.json'),JSON.stringify(report,null,2));console.log(report);

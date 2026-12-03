# -*- coding: utf-8 -*-
"""Texture-only final boundary pass. All non-image GLB bufferViews remain byte-identical."""
import bpy,numpy as np,json,hashlib,struct,sys,argparse
from pathlib import Path
ap=argparse.ArgumentParser();ap.add_argument('--source',required=True);ap.add_argument('--output',required=True);a=ap.parse_args(sys.argv[sys.argv.index('--')+1:]);source=Path(a.source);D=Path(a.output);D.mkdir(parents=True,exist_ok=True)
assert hashlib.sha256(source.read_bytes()).hexdigest()=='77dae27e11bb85b9681d4ae29e7da79943a19876d948d0ea60b571df2eda2767'
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.scene.render.fps=60;bpy.ops.import_scene.gltf(filepath=str(source));rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE');body=bpy.data.objects['RepaNeutralBody'];rig.animation_data.action=None
for p in rig.pose.bones:p.location=(0,0,0);p.rotation_mode='QUATERNION';p.rotation_quaternion=(1,0,0,0);p.scale=(1,1,1)
m=body.data;mat=m.materials[0];node=mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].links[0].from_node;old=node.image;W,H=old.size;rgba=np.empty(W*H*4,np.float32);old.pixels.foreach_get(rgba);rgba=rgba.reshape(H,W,4);initial=rgba.copy();m.calc_loop_triangles();uv=m.uv_layers.active.data;neck=np.zeros((H,W),np.float32);root=neck.copy();protect=neck.copy()
def sm(a,b,x):t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
for tri in m.loop_triangles:
 points=np.array([m.vertices[i].co[:] for i in tri.vertices]);gs=[{body.vertex_groups[g.group].name:g.weight for g in m.vertices[i].groups} for i in tri.vertices];torso=np.array([g.get('hips',0)+g.get('spine',0) for g in gs]);head=np.array([g.get('head',0) for g in gs]);tail=np.array([sum(v for k,v in g.items() if k.startswith('tail.')) for g in gs]);arm=np.array([sum(v for k,v in g.items() if k.startswith(('arm.','hand.'))) for g in gs]);co=np.array([uv[i].uv[:] for i in tri.loops])*[W,H]-.5;lo=np.maximum(np.floor(co.min(0)).astype(int),0);hi=np.minimum(np.ceil(co.max(0)).astype(int),[W-1,H-1])
 if np.any(hi<lo):continue
 X,Y=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1));e1=co[1]-co[0];e2=co[2]-co[0];det=e1[0]*e2[1]-e2[0]*e1[1]
 if abs(det)<1e-9:continue
 dx=X-co[0,0];dy=Y-co[0,1];a=(dx*e2[1]-e2[0]*dy)/det;b=(e1[0]*dy-e1[1]*dx)/det;c=1-a-b;inside=(a>=-1e-5)&(b>=-1e-5)&(c>=-1e-5);P=c[...,None]*points[0]+a[...,None]*points[1]+b[...,None]*points[2];T=c*torso[0]+a*torso[1]+b*torso[2];Hh=c*head[0]+a*head[1]+b*head[2];Tw=c*tail[0]+a*tail[1]+b*tail[2];Aw=c*arm[0]+a*arm[1]+b*arm[2];x,y,z=P[:,:,0],P[:,:,1],P[:,:,2]
 n=sm(-.095,-.080,z)*(1-sm(-.043,-.034,z))*sm(-.10,-.075,y)*(1-sm(.115,.14,np.abs(x+.15)))*sm(.50,.63,T)
 q=sm(-.345,-.31,z)*(1-sm(-.205,-.175,z))*sm(.005,.035,y)*(1-sm(.185,.22,y))*sm(-.145,-.12,x)*(1-sm(.045,.080,x))*sm(.48,.72,T)*(1-sm(.28,.42,Tw))
 protected=np.maximum.reduce([sm(.35,.55,Hh),sm(.12,.25,Aw),sm(.45,.55,Tw)]);sl=np.s_[lo[1]:hi[1]+1,lo[0]:hi[0]+1]
 neck[sl]=np.maximum(neck[sl],np.where(inside,n,0));root[sl]=np.maximum(root[sl],np.where(inside,q,0));protect[sl]=np.maximum(protect[sl],np.where(inside,protected,0))
mask=np.maximum(neck,root)*(1-protect);R,G,Bb=rgba[:,:,0],rgba[:,:,1],rgba[:,:,2];orange=(R>.45)&(G>.18)&(R>G*1.5)&(G>Bb*1.3);alpha=np.where(protect>0,0,mask*orange);shade=np.clip(.78+.32*np.maximum(R,.85),1.05,1.10);brown=np.array([.30,.135,.075],np.float32)[None,None,:]*shade[:,:,None];rgba[:,:,:3]=rgba[:,:,:3]*(1-alpha[:,:,None])+brown*alpha[:,:,None]
new=bpy.data.images.new('OriginalBoundaryFinish',W,H,alpha=True);new.colorspace_settings.name=old.colorspace_settings.name;new.pixels.foreach_set(rgba.ravel());new.filepath_raw=str(D/'boundary-finish-basecolor.png');new.file_format='PNG';new.save();new.pack();node.image=new
im=bpy.data.images.new('BoundaryFinishMask',W,H,alpha=True);v=np.repeat(alpha[:,:,None],4,2);v[:,:,3]=1;im.pixels.foreach_set(v.ravel());im.filepath_raw=str(D/'boundary-finish-mask.png');im.file_format='PNG';im.save()
bpy.ops.wm.save_as_mainfile(filepath=str(D/'neutral-v2-tail-color-finish.blend'))
# Replace only the base-color image in the exact previous GLB; no mesh/rig/clip export.
data=source.read_bytes();n=struct.unpack_from('<I',data,12)[0];j=json.loads(data[20:20+n]);raw=data[28+n:];tex=j['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index'];ii=j['textures'][tex]['source'];vi=j['images'][ii]['bufferView'];out=bytearray();png=(D/'boundary-finish-basecolor.png').read_bytes()
for i,view in enumerate(j['bufferViews']):
 chunk=png if i==vi else raw[view.get('byteOffset',0):view.get('byteOffset',0)+view['byteLength']];out+=b'\0'*(-len(out)%4);view['byteOffset']=len(out);view['byteLength']=len(chunk);out+=chunk
out+=b'\0'*(-len(out)%4);j['buffers'][0]['byteLength']=len(out);js=json.dumps(j,separators=(',',':')).encode();js+=b' '*(-len(js)%4);p=D/'neutral-v2-tail-color-finish.glb';p.write_bytes(struct.pack('<III',0x46546c67,2,28+len(js)+len(out))+struct.pack('<II',len(js),0x4e4f534a)+js+struct.pack('<II',len(out),0x004e4942)+out)
r={'sourceSHA256':hashlib.sha256(data).hexdigest(),'outputSHA256':hashlib.sha256(p.read_bytes()).hexdigest(),'bytes':p.stat().st_size,'neckChangedTexels':int(((neck>0)&(alpha>.01)).sum()),'rootChangedTexels':int(((root>0)&(alpha>.01)).sum()),'protectedMaxFloatChange':float(np.max(np.abs(rgba-initial)*protect[:,:,None])),'scope':'two local base-color regions only; geometry/rig/animation bytes preserved','intentionalPreserved':'head/back-of-head, arms/hands and tail-dominant original stripes'};(D/'finish-manifest.json').write_text(json.dumps(r,indent=2));print(json.dumps(r))

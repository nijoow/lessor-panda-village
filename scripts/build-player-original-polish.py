# -*- coding: utf-8 -*-
"""Blender local tail/color-only derivative of the preserved pre-regeneration model."""
import bpy,numpy as np,json,hashlib,math
from pathlib import Path
from mathutils import Vector
import argparse,sys
ap=argparse.ArgumentParser();ap.add_argument('--source',required=True);ap.add_argument('--output',required=True);args=ap.parse_args(sys.argv[sys.argv.index('--')+1:]);D=Path(args.output);D.mkdir(parents=True,exist_ok=True);source=Path(args.source)
assert hashlib.sha256(source.read_bytes()).hexdigest()=='72da0dc93c78330a06961a9c7d8e8b96650828871b01952800843d7b2db4d70e'
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.scene.render.fps=60;bpy.ops.import_scene.gltf(filepath=str(source));rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE');body=bpy.data.objects['RepaNeutralBody'];rig.animation_data.action=None
for p in rig.pose.bones:p.location=(0,0,0);p.rotation_mode='QUATERNION';p.rotation_quaternion=(1,0,0,0);p.scale=(1,1,1)
m=body.data;original=[v.co.copy() for v in m.vertices];groups=[[(body.vertex_groups[g.group].name,g.weight) for g in v.groups] for v in m.vertices];anchor=rig.data.bones['tail.01'].head_local.copy();segments=[(b.head_local.copy(),b.tail_local.copy()) for b in rig.data.bones if b.name.startswith('tail.')]
for v,gs in zip(m.vertices,groups):
 tw=sum(w for n,w in gs if n.startswith('tail.'))
 if not tw:continue
 best=(1e9,None)
 for a,b in segments:
  ab=b-a;t=max(0,min(1,(v.co-a).dot(ab)/ab.length_squared));c=a+ab*t;dist=(v.co-c).length_squared
  if dist<best[0]:best=(dist,c)
 c=best[1];target=anchor+(c-anchor)*.75+(v.co-c)*.84;v.co=v.co.lerp(target,tw)
bpy.context.view_layer.objects.active=rig;bpy.ops.object.mode_set(mode='EDIT')
for b in rig.data.edit_bones:
 if b.name.startswith('tail.'):
  b.head=anchor+(b.head-anchor)*.75;b.tail=anchor+(b.tail-anchor)*.75
bpy.ops.object.mode_set(mode='OBJECT');m.update()
# Rasterize physical regions into the existing UV atlas. Protect head, arms, cream and tail.
mat=m.materials[0];bs=mat.node_tree.nodes['Principled BSDF'];node=bs.inputs['Base Color'].links[0].from_node;old=node.image;W,H=old.size;rgba=np.empty(W*H*4,np.float32);old.pixels.foreach_get(rgba);rgba=rgba.reshape(H,W,4);mask=np.zeros((H,W),np.float32);protected=np.zeros((H,W),np.float32);uv=m.uv_layers.active.data;m.calc_loop_triangles()
def sm(a,b,x):t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
for tri in m.loop_triangles:
 vs=list(tri.vertices);points=np.array([original[i][:] for i in vs]);torso=np.array([sum(w for n,w in groups[i] if n in ['spine','hips']) for i in vs]);protect=np.array([sum(w for n,w in groups[i] if n.startswith(('head','arm.','hand.','tail.'))) for i in vs]);co=np.array([uv[i].uv[:] for i in tri.loops])*[W,H]-.5;lo=np.maximum(np.floor(co.min(0)).astype(int),0);hi=np.minimum(np.ceil(co.max(0)).astype(int),[W-1,H-1])
 if np.any(hi<lo):continue
 X,Y=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1));e1=co[1]-co[0];e2=co[2]-co[0];det=e1[0]*e2[1]-e2[0]*e1[1]
 if abs(det)<1e-9:continue
 dx=X-co[0,0];dy=Y-co[0,1];a=(dx*e2[1]-e2[0]*dy)/det;b=(e1[0]*dy-dx*e1[1])/det;c=1-a-b;inside=(a>=-1e-5)&(b>=-1e-5)&(c>=-1e-5);P=c[...,None]*points[0]+a[...,None]*points[1]+b[...,None]*points[2];T=c*torso[0]+a*torso[1]+b*torso[2];protectW=c*protect[0]+a*protect[1]+b*protect[2];x=np.abs(P[:,:,0]+.15);y=P[:,:,1];z=P[:,:,2]
 back=sm(-.10,-.045,y)*sm(-.36,-.32,z)*(1-sm(-.030,-.018,z))
 # Only upper inner torso visible through the arm gap. Arms themselves are excluded by skin groups.
 axilla=sm(.115,.145,x)*(1-sm(.18,.205,x))*sm(-.19,-.16,z)*(1-sm(-.075,-.045,z))*(1-sm(-.065,-.015,y))
 amount=np.maximum(back,axilla)*sm(.05,.5,T)*(1-sm(.01,.06,protectW));sl=np.s_[lo[1]:hi[1]+1,lo[0]:hi[0]+1]
 mask[sl]=np.maximum(mask[sl],np.where(inside,amount,0));protected[sl]=np.maximum(protected[sl],np.where(inside,sm(.01,.10,protectW),0))
# Bounded padding prevents orange mip fringes without spilling onto protected islands.
for _ in range(3):mask=np.maximum.reduce([mask,np.roll(mask,1,0),np.roll(mask,-1,0),np.roll(mask,1,1),np.roll(mask,-1,1)])
for _ in range(3):protected=np.maximum.reduce([protected,np.roll(protected,1,0),np.roll(protected,-1,0),np.roll(protected,1,1),np.roll(protected,-1,1)])
R,G,Blue=rgba[:,:,0],rgba[:,:,1],rgba[:,:,2];orange=(R>G*1.35)&(G>Blue*1.20)&(R>.25);alpha=mask*(1-protected)*orange;shade=np.clip(.78+.32*R,.78,1.12);brown=np.array([.30,.135,.075],np.float32)[None,None,:]*shade[:,:,None];rgba[:,:,:3]=rgba[:,:,:3]*(1-alpha[:,:,None])+brown*alpha[:,:,None]
im=bpy.data.images.new('OriginalTailColorReview',width=W,height=H,alpha=True);im.colorspace_settings.name=old.colorspace_settings.name;im.pixels.foreach_set(rgba.ravel());im.filepath_raw=str(D/'tail-color-basecolor.png');im.file_format='PNG';im.save();im.pack();node.image=im
maskim=bpy.data.images.new('LocalColorMask',width=W,height=H,alpha=True);p=np.repeat(alpha[:,:,None],4,axis=2);p[:,:,3]=1;maskim.pixels.foreach_set(p.ravel());maskim.filepath_raw=str(D/'color-mask.png');maskim.file_format='PNG';maskim.save()
untouched=[i for i,gs in enumerate(groups) if not any(n.startswith('tail.') and w>0 for n,w in gs)];delta=max((m.vertices[i].co-original[i]).length for i in untouched);assert delta==0
bpy.ops.object.select_all(action='DESELECT');body.select_set(True);rig.select_set(True);bpy.context.view_layer.objects.active=rig
bpy.ops.export_scene.gltf(filepath=str(D/'neutral-v2-tail-color-review.glb'),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='ACTIONS',export_anim_single_armature=True,export_force_sampling=True,export_frame_range=False,export_extras=True)
# Restore protected source values after Blender's float32 import/export round trip.
import struct

def read_doc(p):
 data=p.read_bytes();n=struct.unpack_from('<I',data,12)[0];return json.loads(data[20:20+n]),bytearray(data[28+n:])
def access(doc,raw,idx):
 a=doc['accessors'][idx];v=doc['bufferViews'][a['bufferView']];n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']];size={5121:1,5123:2,5125:4,5126:4}[a['componentType']];start=v.get('byteOffset',0)+a.get('byteOffset',0);stride=v.get('byteStride',n*size);return a,start,stride,n,size
outpath=D/'neutral-v2-tail-color-review.glb';a,ar=read_doc(source);b,br=read_doc(outpath);pa=a['meshes'][0]['primitives'][0];pb=b['meshes'][0]['primitives'][0];na=[a['nodes'][i]['name'] for i in a['skins'][0]['joints']];nb=[b['nodes'][i]['name'] for i in b['skins'][0]['joints']];assert len(na)==len(nb)==15
attrs={k:(access(a,ar,pa['attributes'][k]),access(b,br,pb['attributes'][k])) for k in ['POSITION','NORMAL','TEXCOORD_0','JOINTS_0','WEIGHTS_0']}
for k,(sa,sb) in attrs.items():assert sa[0]['count']==sb[0]['count'] and sa[0]['componentType']==sb[0]['componentType']
N=attrs['POSITION'][0][0]['count'];kept=0
for i in range(N):
 ja,jb=attrs['JOINTS_0'];wa,wb=attrs['WEIGHTS_0'];js=list(ar[ja[1]+i*ja[2]:ja[1]+i*ja[2]+4]);ws=struct.unpack_from('<4f',ar,wa[1]+i*wa[2]);tail=any(na[j].startswith('tail.') and w>0 for j,w in zip(js,ws));br[jb[1]+i*jb[2]:jb[1]+i*jb[2]+4]=bytes(nb.index(na[j]) for j in js);br[wb[1]+i*wb[2]:wb[1]+i*wb[2]+16]=ar[wa[1]+i*wa[2]:wa[1]+i*wa[2]+16]
 for k in ['POSITION','NORMAL','TEXCOORD_0']:
  if tail and k!='TEXCOORD_0':continue
  sa,sb=attrs[k];length=sa[3]*sa[4];br[sb[1]+i*sb[2]:sb[1]+i*sb[2]+length]=ar[sa[1]+i*sa[2]:sa[1]+i*sa[2]+length]
 kept+=not tail
ac,start,stride,_,_=attrs['POSITION'][1];pts=[struct.unpack_from('<3f',br,start+i*stride) for i in range(N)];ac['min']=[min(p[c] for p in pts) for c in range(3)];ac['max']=[max(p[c] for p in pts) for c in range(3)];js=json.dumps(b,separators=(',',':')).encode();js+=b' '*(-len(js)%4);outpath.write_bytes(struct.pack('<III',0x46546c67,2,28+len(js)+len(br))+struct.pack('<II',len(js),0x4e4f534a)+js+struct.pack('<II',len(br),0x004e4942)+br);print('Restored protected GLB source position/normal/UV/weight values:',kept)

bpy.ops.wm.save_as_mainfile(filepath=str(D/'neutral-v2-tail-color-review.blend'))
r={'sourceSHA256':hashlib.sha256(source.read_bytes()).hexdigest(),'tailCenterlineScale':.75,'tailRadiusScale':.84,'nonTailVertices':len(untouched),'nonTailMaxPositionDelta':delta,'repaintedTexels':int((alpha>.05).sum()),'protected':'head / arms / hands / tail and non-orange cream texels','rearColorStatus':'warm brown proposal; no approved rear reference','animations':'existing clips preserved; no new animation authoring; behavior not reapproved','triangles':sum(len(p.vertices)-2 for p in m.polygons)};(D/'manifest.json').write_text(json.dumps(r,indent=2));print(json.dumps(r))

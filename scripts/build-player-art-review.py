"""Blender 5: reproduce local review derivatives; never overwrite input GLBs.
Usage: blender -b --python scripts/build-player-art-review.py -- SOURCE_DIR OUTPUT_DIR
SOURCE_DIR contains the preserved neutral-v2.glb. Output is a separate unapproved art proposal.
"""
import bpy,bmesh,sys,pathlib,math,json,hashlib,struct,copy
from mathutils import Vector,Quaternion
args=sys.argv[sys.argv.index('--')+1:];source=pathlib.Path(args[0]);out=pathlib.Path(args[1]);out.mkdir(parents=True,exist_ok=True)
manifest={}
def load(name):
 bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.scene.render.fps=60;p=source/(name+'.glb');bpy.ops.import_scene.gltf(filepath=str(p));return hashlib.sha256(p.read_bytes()).hexdigest()
def assemble_art(path):
 # Keep original topology, UVs, normals and weights. Blender round-trip can alter split normals.
 # Substitute the edited rest positions, matching tail bind matrices, texture, and native clips.
 def read(p):
  b=p.read_bytes();n=struct.unpack_from('<I',b,12)[0];j=json.loads(b[20:20+n]);return j,b[28+n:]
 base,raw=read(source/'neutral-v2.glb');new,nraw=read(path);chunks=[bytearray(raw[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']]) for v in base['bufferViews']]
 pos=base['accessors'][base['meshes'][0]['primitives'][0]['attributes']['POSITION']];view=base['bufferViews'][pos['bufferView']];stride=view.get('byteStride',12);chunk=chunks[pos['bufferView']]
 for i,v in enumerate(body.data.vertices):
  if any(g.group in tail_groups and g.weight>1e-8 for g in v.groups):struct.pack_into('<3f',chunk,pos.get('byteOffset',0)+i*stride,v.co.x,v.co.z,-v.co.y)
 pos['min']=[min(struct.unpack_from('<3f',chunk,pos.get('byteOffset',0)+i*stride)[a] for i in range(pos['count'])) for a in range(3)]
 pos['max']=[max(struct.unpack_from('<3f',chunk,pos.get('byteOffset',0)+i*stride)[a] for i in range(pos['count'])) for a in range(3)]
 ni={n.get('name'):i for i,n in enumerate(new['nodes'])};bi={n.get('name'):i for i,n in enumerate(base['nodes'])}
 for name in ['tail.01','tail.02','tail.03']:
  # Preserve the source parent-relative rotation/scale; uniform shortening changes translation only.
  base['nodes'][bi[name]]['translation']=new['nodes'][ni[name]]['translation']
 oldacc=base['accessors'][base['skins'][0]['inverseBindMatrices']];newacc=new['accessors'][new['skins'][0]['inverseBindMatrices']];nv=new['bufferViews'][newacc['bufferView']]
 newjoint={new['nodes'][n]['name']:i for i,n in enumerate(new['skins'][0]['joints'])}
 for i,n in enumerate(base['skins'][0]['joints']):
  name=base['nodes'][n]['name']
  if name.startswith('tail.'):
   off=nv.get('byteOffset',0)+newacc.get('byteOffset',0)+newjoint[name]*64
   chunks[oldacc['bufferView']][oldacc.get('byteOffset',0)+i*64:oldacc.get('byteOffset',0)+(i+1)*64]=nraw[off:off+64]
 color=base['textures'][base['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index']]['source'];image=base['images'][color];chunks[image['bufferView']]=bytearray((out/'art-basecolor.png').read_bytes());image['name']='RepaArtTorsoProposal';image['mimeType']='image/png'
 views={};accessors={}
 def copy_accessor(index):
  if index in accessors:return accessors[index]
  a=copy.deepcopy(new['accessors'][index]);vi=a['bufferView']
  if vi not in views:
   v=copy.deepcopy(new['bufferViews'][vi]);start=v.get('byteOffset',0);chunks.append(bytearray(nraw[start:start+v['byteLength']]));views[vi]=len(base['bufferViews']);base['bufferViews'].append(v)
  a['bufferView']=views[vi];accessors[index]=len(base['accessors']);base['accessors'].append(a);return accessors[index]
 base['animations']=[]
 for original_clip in new['animations']:
  clip=copy.deepcopy(original_clip)
  for sample in clip['samplers']:sample['input']=copy_accessor(sample['input']);sample['output']=copy_accessor(sample['output'])
  for channel in clip['channels']:channel['target']['node']=bi[new['nodes'][channel['target']['node']]['name']]
  base['animations'].append(clip)
 data=bytearray()
 for v,chunk in zip(base['bufferViews'],chunks):
  while len(data)%4:data.append(0)
  v['byteOffset']=len(data);v['byteLength']=len(chunk);v['buffer']=0;data.extend(chunk)
 base['buffers'][0]['byteLength']=len(data);j=json.dumps(base,separators=(',',':')).encode();j+=b' '*((-len(j))%4);data+=bytes((-len(data))%4)
 path.write_bytes(struct.pack('<III',0x46546c67,2,28+len(j)+len(data))+struct.pack('<II',len(j),0x4e4f534a)+j+struct.pack('<II',len(data),0x004e4942)+data)

def export(name,animations=False):
 p=out/(name+'.glb');bpy.ops.export_scene.gltf(filepath=str(p),export_format='GLB',use_selection=True,export_animations=animations,export_animation_mode='ACTIONS',export_anim_single_armature=True,export_force_sampling=True,export_frame_range=False,export_extras=True)
 if name=='neutral-v3-art':assemble_art(p)
 return {'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
def select(objs):
 bpy.ops.object.select_all(action='DESELECT')
 for o in objs:o.select_set(True)
 bpy.context.view_layer.objects.active=objs[0]
# Candidate: original mesh, texture, weights and idle retained. Native 15-bone clips only.
h=load('neutral-v2')
if h!='55381d01f7212b239b63b1edb0ccbb09218a6db539905149bfbb5e6fc3b36ae2':raise RuntimeError('Unexpected neutral-v2 source')
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE');body=next(o for o in bpy.context.scene.objects if o.type=='MESH' and o.name=='RepaNeutralBody');bones=rig.pose.bones

# Art proposal: shorten/narrow the existing tail and move its rest joints coherently.
# Uniform affine transform around the root preserves bone rolls and normalized weights.
anchor=rig.data.bones['tail.01'].head_local.copy();factor=.68
original_tail={b.name:{'head':list(b.head_local),'tail':list(b.tail_local)} for b in rig.data.bones if b.name.startswith('tail.')}
tail_groups={g.index for g in body.vertex_groups if g.name.startswith('tail.')}
for v in body.data.vertices:
 w=sum(g.weight for g in v.groups if g.group in tail_groups)
 v.co= v.co.lerp(anchor+(v.co-anchor)*factor,w)
bpy.context.view_layer.objects.active=rig;bpy.ops.object.mode_set(mode='EDIT')
for b in rig.data.edit_bones:
 if b.name.startswith('tail.'):
  b.head=anchor+(b.head-anchor)*factor;b.tail=anchor+(b.tail-anchor)*factor
bpy.ops.object.mode_set(mode='OBJECT');body.data.update()
# Paint only torso/underarm surface in UV space, not the whole atlas.
# Existing head, cream belly, tail stripes and normal map stay untouched.
import numpy as np
mat=body.data.materials[0];bs=mat.node_tree.nodes.get('Principled BSDF');tex=bs.inputs['Base Color'].links[0].from_node.image
W,H=tex.size;rgba=np.array(tex.pixels[:],dtype=np.float32).reshape((H,W,4));mask=np.zeros((H,W),dtype=np.float32);protected=np.zeros((H,W),dtype=bool)
uv=body.data.uv_layers.active.data;body.data.calc_loop_triangles()
def smooth(a,b,x):
 t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
for tri in body.data.loop_triangles:
 points=np.array([body.data.vertices[i].co[:] for i in tri.vertices]);tw=np.array([sum(g.weight for g in body.data.vertices[i].groups if g.group in tail_groups) for i in tri.vertices])
 head_surface=any(any(body.vertex_groups[g.group].name=='head' and g.weight>.3 for g in body.data.vertices[i].groups) for i in tri.vertices)
 if not head_surface and (points[:,2].min()>-.025 or points[:,2].max()<-.34 or tw.min()>.9):continue
 coords=np.array([uv[i].uv[:] for i in tri.loops])*[W,H]-.5
 lo=np.maximum(np.floor(coords.min(axis=0)).astype(int),0);hi=np.minimum(np.ceil(coords.max(axis=0)).astype(int),[W-1,H-1])
 if np.any(hi<lo):continue
 X,Y=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1));v0=coords[1]-coords[0];v1=coords[2]-coords[0];det=v0[0]*v1[1]-v1[0]*v0[1]
 if abs(det)<1e-9:continue
 dx=X-coords[0,0];dy=Y-coords[0,1];a=(dx*v1[1]-v1[0]*dy)/det;b=(v0[0]*dy-dx*v0[1])/det;c=1-a-b
 inside=(a>=-1e-5)&(b>=-1e-5)&(c>=-1e-5)
 if head_surface:
  protected[lo[1]:hi[1]+1,lo[0]:hi[0]+1]|=inside;continue
 P=c[...,None]*points[0]+a[...,None]*points[1]+b[...,None]*points[2];T=c*tw[0]+a*tw[1]+b*tw[2]
 back=smooth(-.13,-.07,P[:,:,1]);side=smooth(.065,.11,np.abs(P[:,:,0]+.15))
 amount=np.maximum(back,side)*smooth(-.025,-.06,P[:,:,2])*(1-smooth(.1,.7,T))
 region=mask[lo[1]:hi[1]+1,lo[0]:hi[0]+1];region[:]=np.maximum(region,np.where(inside,amount,0))
# Grow into UV padding to avoid mip-level orange fringes. This only changes orange texels.
for _ in range(4):mask=np.maximum.reduce([mask,np.roll(mask,1,0),np.roll(mask,-1,0),np.roll(mask,1,1),np.roll(mask,-1,1)])
R,G,B=rgba[:,:,0],rgba[:,:,1],rgba[:,:,2];orange=(R>G*1.45)&(G>B*1.35)&(R>.35)
alpha=mask*orange*(~protected);shade=np.clip(.78+.32*R,.75,1.15);brown=np.array([.255,.115,.055],dtype=np.float32)[None,None,:]*shade[:,:,None]
rgba[:,:,:3]=rgba[:,:,:3]*(1-alpha[:,:,None])+brown*alpha[:,:,None]
new=bpy.data.images.new('RepaArtTorsoProposal',width=W,height=H,alpha=True);new.pixels.foreach_set(rgba.ravel());new.filepath_raw=str(out/'art-basecolor.png');new.file_format='PNG';new.save();new.pack();bs.inputs['Base Color'].links[0].from_node.image=new
maskim=bpy.data.images.new('ChangedTorsoMask',width=W,height=H,alpha=True);m=np.repeat(alpha[:,:,None],4,axis=2);m[:,:,3]=1;maskim.pixels.foreach_set(m.ravel());maskim.filepath_raw=str(out/'torso-mask.png');maskim.file_format='PNG';maskim.save()
manifest['art']={'status':'unapproved proposal; no approved posterior reference','tailRestScale':factor,'tailOriginalBones':original_tail,'tailNewBones':{b.name:{'head':list(b.head_local),'tail':list(b.tail_local)} for b in rig.data.bones if b.name.startswith('tail.')},'repaintedTexels':int((alpha>.05).sum()),'textureResolution':[W,H],'geometryTriangles':sum(len(p.vertices)-2 for p in body.data.polygons),'tailSitTranslationModelUnits':[0,-.065,.045]}

idle=rig.animation_data.action
if idle:idle.name='RepaSoftIdle'
scale=2.7130698335531633/.8052492141723633
# Root remains at source origin; adapter centers body in world space.
def reset():
 for b in bones:b.location=(0,0,0);b.rotation_mode='QUATERNION';b.rotation_quaternion=(1,0,0,0);b.scale=(1,1,1)
def rot(name,axis,angle):
 b=bones[name];local=b.bone.matrix_local.to_quaternion().inverted()@Vector(axis);b.rotation_quaternion=Quaternion(local,angle)
def move(name,v):bones[name].location=bones[name].bone.matrix_local.to_quaternion().inverted()@Vector(v)
def vertices():
 bpy.context.view_layer.update();o=body.evaluated_get(bpy.context.evaluated_depsgraph_get());m=o.to_mesh();v=[o.matrix_world@x.co for x in m.vertices];o.to_mesh_clear();return v
# Source vertex groups let contact calibration ignore head and tail.
foot_indices={side:[v.index for v in body.data.vertices if any(g.group in {body.vertex_groups.get('foot.'+side).index,body.vertex_groups.get('leg.'+side).index} and g.weight>.5 for g in v.groups) and v.co.z<-.34] for side in ['L','R']}
butt_indices=[v.index for v in body.data.vertices if -.27<v.co.x<-.03 and -.10<v.co.y<.05 and -.345<v.co.z<-.27]
bpy.context.scene.render.fps=60
contacts=[]
for clip,duration in [('RepaWalk',20),('RepaSit',60)]:
 rig.animation_data.action=bpy.data.actions.new(clip)
 for f in range(duration+1):
  reset();phase=f/duration*2*math.pi
  if clip=='RepaWalk':
   # 0.333s cycle: stance sweeps 0.8 world units at village walk speed 4.8.
   for side,offset in [('L',0),('R',.5)]:
    t=(f/duration+offset)%1
    if t<.5:forward=.4-.8*t/.5;lift=0
    else:u=(t-.5)/.5;forward=-.4+.8*u;lift=.14*math.sin(math.pi*u)
    move('leg.'+side,(0,-forward/scale,lift/scale));rot('leg.'+side,(1,0,0),-.12*math.sin(phase+offset*2*math.pi));rot('foot.'+side,(1,0,0),.12*math.sin(phase+offset*2*math.pi))
   rot('arm.L',(1,0,0),.16*math.sin(phase));rot('arm.R',(1,0,0),-.16*math.sin(phase));rot('tail.01',(0,0,1),.04*math.sin(phase));rot('head',(0,1,0),.015*math.sin(phase))
   v=vertices();stance='L' if (f/duration)%1<.5 else 'R';low=min(v[i].z for i in foot_indices[stance]);move('root',(0,0,-.4086564779281616-low));v=vertices();contacts.append({'frame':f,'stance':stance,'minY':(min(v[i].z for i in foot_indices[stance])+.4086564779281616)*scale})
  else:
   rot('leg.L',(1,0,0),-1.1);rot('leg.R',(1,0,0),-1.1)
   rot('foot.L',(1,0,0),.7);rot('foot.R',(1,0,0),.7)
   rot('arm.L',(1,0,0),-.12);rot('arm.R',(1,0,0),-.12)
   # Sweep the wide source tail toward the free side/front, outside the backrest.
   rot('tail.01',(0,0,1),-1.05);move('tail.01',(0,-.065,.045))
   rot('tail.02',(1,0,0),-.2);rot('head',(1,0,0),.01*math.sin(phase))
   v=vertices();low=min(v[i].z for i in butt_indices);move('root',(0,-.06,(.53/scale-.4086564779281616)-low))
  for b in bones:
   b.keyframe_insert('location',frame=f);b.keyframe_insert('rotation_quaternion',frame=f);b.keyframe_insert('scale',frame=f)
 rig.animation_data.action.use_fake_user=True
rig.animation_data.action=idle;reset();bpy.context.scene.frame_set(1);select([rig,body]);manifest['candidate']={'source_sha256':h,'walkContactMaxError':max(abs(x['minY']) for x in contacts),'contacts':contacts,**export('neutral-v3-art',True)}

(out/'art-manifest.json').write_text(json.dumps(manifest,indent=2))
bpy.ops.wm.save_as_mainfile(filepath=str(out/'neutral-v3-art.blend'))
print(json.dumps(manifest['art'],indent=2))

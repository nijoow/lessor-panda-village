"""Blender 5: reproduce local review derivatives; never overwrite input GLBs.
Usage: blender -b --python scripts/build-local-village-assets.py -- SOURCE_DIR OUTPUT_DIR
SOURCE_DIR contains neutral-v2.glb, mailbox.glb, shelter.glb, plant.glb.
"""
import bpy,bmesh,sys,pathlib,math,json,hashlib,struct,copy
from mathutils import Vector,Quaternion
args=sys.argv[sys.argv.index('--')+1:];source=pathlib.Path(args[0]);out=pathlib.Path(args[1]);out.mkdir(parents=True,exist_ok=True)
manifest={}
def load(name):
 bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.scene.render.fps=60;p=source/(name+'.glb');bpy.ops.import_scene.gltf(filepath=str(p));return hashlib.sha256(p.read_bytes()).hexdigest()
def append_native_clips(path,original):
 # Keep original geometry, texture, bind matrices and idle byte-for-byte; append only native tracks.
 def read(p):
  b=p.read_bytes();n=struct.unpack_from('<I',b,12)[0];return json.loads(b[20:20+n]),b[28+n:]
 base,raw=read(original);new,newraw=read(path);data=bytearray(raw[:base['buffers'][0]['byteLength']]);views={};accessors={};nodes={n.get('name'):i for i,n in enumerate(base['nodes'])}
 def accessor(index):
  if index in accessors:return accessors[index]
  a=copy.deepcopy(new['accessors'][index]);vi=a['bufferView']
  if vi not in views:
   v=copy.deepcopy(new['bufferViews'][vi]);start=v.get('byteOffset',0);chunk=newraw[start:start+v['byteLength']]
   while len(data)%4:data.append(0)
   v['byteOffset']=len(data);v['buffer']=0;data.extend(chunk);views[vi]=len(base['bufferViews']);base['bufferViews'].append(v)
  a['bufferView']=views[vi];accessors[index]=len(base['accessors']);base['accessors'].append(a);return accessors[index]
 for original_clip in new['animations']:
  if original_clip['name'] not in ['RepaWalk','RepaSit']:continue
  clip=copy.deepcopy(original_clip)
  for sample in clip['samplers']:sample['input']=accessor(sample['input']);sample['output']=accessor(sample['output'])
  for channel in clip['channels']:channel['target']['node']=nodes[new['nodes'][channel['target']['node']]['name']]
  base['animations'].append(clip)
 base['buffers'][0]['byteLength']=len(data);j=json.dumps(base,separators=(',',':')).encode();j+=b' '*((-len(j))%4);data+=bytes((-len(data))%4)
 path.write_bytes(struct.pack('<III',0x46546c67,2,28+len(j)+len(data))+struct.pack('<II',len(j),0x4e4f534a)+j+struct.pack('<II',len(data),0x004e4942)+data)
def export(name,animations=False):
 p=out/(name+'.glb');bpy.ops.export_scene.gltf(filepath=str(p),export_format='GLB',use_selection=True,export_animations=animations,export_animation_mode='ACTIONS',export_anim_single_armature=True,export_force_sampling=True,export_frame_range=False,export_extras=True)
 if name=='neutral-v2-motion':append_native_clips(p,source/'neutral-v2.glb')
 return {'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
def select(objs):
 bpy.ops.object.select_all(action='DESELECT')
 for o in objs:o.select_set(True)
 bpy.context.view_layer.objects.active=objs[0]
# Candidate: original mesh, texture, weights and idle retained. Native 15-bone clips only.
h=load('neutral-v2')
if h!='55381d01f7212b239b63b1edb0ccbb09218a6db539905149bfbb5e6fc3b36ae2':raise RuntimeError('Unexpected neutral-v2 source')
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE');body=next(o for o in bpy.context.scene.objects if o.type=='MESH' and o.name=='RepaNeutralBody');bones=rig.pose.bones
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
   rot('tail.01',(0,0,1),-1.0);move('tail.01',(0,-.18,.08))
   rot('tail.02',(1,0,0),-.2);rot('head',(1,0,0),.01*math.sin(phase))
   v=vertices();low=min(v[i].z for i in butt_indices);move('root',(0,-.06,(.53/scale-.4086564779281616)-low))
  for b in bones:
   b.keyframe_insert('location',frame=f);b.keyframe_insert('rotation_quaternion',frame=f);b.keyframe_insert('scale',frame=f)
 rig.animation_data.action.use_fake_user=True
rig.animation_data.action=idle;reset();bpy.context.scene.frame_set(1);select([rig,body]);manifest['candidate']={'source_sha256':h,'walkContactMaxError':max(abs(x['minY']) for x in contacts),'contacts':contacts,**export('neutral-v2-motion',True)}
if '--candidate-only' in args:
 old=json.loads((out/'manifest.json').read_text()) if (out/'manifest.json').exists() else {};old.update(manifest);(out/'manifest.json').write_text(json.dumps(old,indent=2));sys.exit(0)
# Props: preserve source, normalize foot origin, restore normals, assign flat PBR colors.
for name,height,target in [('mailbox',1.8,12000),('shelter',4.4,24000),('plant',1.6,18000)]:
 h=load(name);o=next(o for o in bpy.context.scene.objects if o.type=='MESH');select([o]);before=sum(len(p.vertices)-2 for p in o.data.polygons);verts=o.data.vertices;minz=min(v.co.z for v in verts);maxz=max(v.co.z for v in verts);span=maxz-minz;removed=0
 if name=='shelter':
  # Detach fused floor at 7% height; retain the detached lower part in its own GLB.
  floor=o.copy();floor.data=o.data.copy();bpy.context.collection.objects.link(floor);floor.name='DetachedFloor'
  cut=minz+span*.07
  for ob,clear_inner,clear_outer in [(o,True,False),(floor,False,True)]:
   bm=bmesh.new();bm.from_mesh(ob.data);bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),dist=.00001,plane_co=(0,0,cut),plane_no=(0,0,1),clear_inner=clear_inner,clear_outer=clear_outer);bm.to_mesh(ob.data);bm.free()
  select([floor]);export('shelter-detached-floor');floor.hide_render=True;floor.hide_set(True);select([o]);removed=before-sum(len(p.vertices)-2 for p in o.data.polygons)
 # Decimate original mesh before assigning region slots to avoid seam protection overhead.
 mod=o.modifiers.new('Web review budget','DECIMATE');mod.ratio=min(1,target/max(1,sum(len(p.vertices)-2 for p in o.data.polygons)));bpy.ops.object.modifier_apply(modifier=mod.name)
 bm=bmesh.new();bm.from_mesh(o.data);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(o.data);bm.free()
 mi=Vector([min(v.co[i] for v in o.data.vertices) for i in range(3)]);ma=Vector([max(v.co[i] for v in o.data.vertices) for i in range(3)]);factor=height/(ma.z-mi.z);center=(mi+ma)/2
 for v in o.data.vertices:v.co=Vector(((v.co.x-center.x)*factor,(v.co.y-center.y)*factor,(v.co.z-mi.z)*factor))
 colors={'mailbox':[(.26,.105,.045,1),(.53,.21,.09,1),(.65,.43,.19,1)],'shelter':[(.22,.10,.045,1),(.12,.22,.19,1)],'plant':[(.49,.19,.09,1),(.10,.28,.12,1)]}[name]
 for i,c in enumerate(colors):
  m=bpy.data.materials.new(name+'-'+str(i));m.diffuse_color=c;m.use_nodes=True;bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=c;bs.inputs['Roughness'].default_value=.85;o.data.materials.append(m)
 for p in o.data.polygons:
  z=sum(o.data.vertices[i].co.z for i in p.vertices)/len(p.vertices)
  radius=sum(math.hypot(o.data.vertices[i].co.x,o.data.vertices[i].co.y) for i in p.vertices)/len(p.vertices)
  p.material_index=(0 if z<height*.48 and radius<height*.34 else 1) if name=='plant' else ((0 if z<height*.55 else 1 if z<height*.85 else 2) if name=='mailbox' else (0 if z<height*.58 else 1));p.use_smooth=True
 o.name=name+'-review';select([o]);manifest[name]={'source_sha256':h,'beforeTris':before,'afterTris':sum(len(p.vertices)-2 for p in o.data.polygons),'removedFloorTris':removed,'height':height,'uv':False,**export(name+'-review')}
(out/'manifest.json').write_text(json.dumps(manifest,indent=2))
print(json.dumps({k:{a:b for a,b in v.items() if a!='contacts'} for k,v in manifest.items()},indent=2))

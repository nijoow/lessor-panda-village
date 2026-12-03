"""Refine the preserved Repa/Remi review meshes without replacing their faces.

Blender -b --python-exit-code 1 --python scripts/refine-character-silhouettes.py --
  --repa REPA_BLEND --remi REMI_BLEND --output NEW_DIRECTORY
"""
import argparse
import hashlib
import heapq
import json
import math
import sys
from pathlib import Path
import bpy
import numpy as np
from mathutils import Vector,Quaternion,Matrix
from mathutils.kdtree import KDTree

INPUT_HASHES={'repa':'da604e28cd8ae9fd90f240efee03fef3d17a020bf541ebcf48421bc2c4ad2ba8','remi':'3dc7105523c34be11416d206dafc7897e375c26458569a81b2f445e59c24a92c'}

def sm(a,b,x):
 t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)

def connected_surface(mesh):
 lookup,groups,ids={},[],[]
 for v in mesh.vertices:
  key=tuple(round(x,5)for x in v.co)
  if key not in lookup:lookup[key]=len(groups);groups.append([])
  ids.append(lookup[key]);groups[ids[-1]].append(v.index)
 neighbors=[set()for _ in groups]
 for edge in mesh.edges:
  a,b=[ids[i]for i in edge.vertices]
  if a!=b:neighbors[a].add(b);neighbors[b].add(a)
 return groups,ids,neighbors

def tail_membership(mesh,groups,ids,neighbors):
 points=[mesh.vertices[g[0]].co.copy()for g in groups];tree=KDTree(len(points))
 for i,p in enumerate(points):tree.insert(p,i)
 tree.balance();graph=[[(j,(points[i]-points[j]).length)for j in ns]for i,ns in enumerate(neighbors)]
 def distance(seeds):
  d=[math.inf]*len(points);queue=[]
  for seed in seeds:
   _,i,_=tree.find(Vector(seed));d[i]=0;heapq.heappush(queue,(0,i))
  while queue:
   value,i=heapq.heappop(queue)
   if value!=d[i]:continue
   for j,length in graph[i]:
    v=value+length
    if v<d[j]:d[j]=v;heapq.heappush(queue,(v,j))
  return d
 tail=distance([(1.60,.35,1.0),(1.25,-.03,.95),(1.1,.7,.65),(.85,.35,.25)])
 body=distance([(.87,-.40,.84),(.90,-.16,.85),(.38,-.20,.12),(-.38,-.20,.12),(0,-.43,.80),(0,.35,.75),(0,-.45,1.8),(0,.30,1.8)])
 result=[]
 for v in mesh.vertices:
  x,y,z=v.co;g=ids[v.index]
  t=float(sm(.18,.40,x)*sm(-.08,.20,body[g]-tail[g])*(1-sm(1.5,1.7,z)))
  # The front foot exclusion is bounded to the actual paws, not the whole tail.
  t*=1-float((1-sm(.62,.72,x))*(1-sm(.20,.35,y))*(1-sm(.30,.50,z)))
  if x>.78 and y>-.09 and z<1.42:t=max(t,float(sm(.78,.94,x)))
  result.append(t)
 return result

def paint_remi(body,tail,out):
 mesh=body.data;bs=mesh.materials[0].node_tree.nodes.get('Principled BSDF');node=bs.inputs['Base Color'].links[0].from_node;old=node.image
 w,h=old.size;rgba=np.empty(w*h*4,np.float32);old.pixels.foreach_get(rgba);rgba=rgba.reshape(h,w,4);original=rgba.copy()
 weights=[{body.vertex_groups[g.group].name:g.weight for g in v.groups}for v in mesh.vertices]
 bodymask=np.array([max(0,1-sum(v for n,v in d.items()if n=='head'or n.startswith(('hand.','foot.','tail.'))))for d in weights])
 # A curved centreline gives both rings one continuous circumference, including
 # the face previously hidden behind the hand. Its ends are orange.
 curve=np.array([[.32,.40,.53],[.72,.38,.32],[1.16,.36,.39],[1.48,.34,.70],[1.52,.34,1.16]])
 lengths=np.linalg.norm(np.diff(curve,axis=0),axis=1);total=lengths.sum();starts=np.r_[0,np.cumsum(lengths)[:-1]]
 mesh.calc_loop_triangles();uv=mesh.uv_layers.active.data;painted=0
 orange=np.array([.965,.485,.155]);brown=np.array([.37,.17,.075])
 for tri in mesh.loop_triangles:
  indices=list(tri.vertices);ta=np.array([tail[i]for i in indices]);ba=bodymask[indices]
  lower_paw=any(mesh.vertices[i].co.z<.40 and abs(mesh.vertices[i].co.x)<.67 and tail[i]<.1 for i in indices)
  if max(ta.max(),ba.max())<.01 and not lower_paw:continue
  pts=np.array([mesh.vertices[i].co[:]for i in indices]);co=np.array([uv[i].uv[:]for i in tri.loops])*[w,h]-.5
  lo=np.maximum(np.floor(co.min(0)).astype(int)-3,0);hi=np.minimum(np.ceil(co.max(0)).astype(int)+3,[w-1,h-1])
  if np.any(hi<lo):continue
  xx,yy=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1))
  e1,e2=co[1]-co[0],co[2]-co[0];det=e1[0]*e2[1]-e2[0]*e1[1]
  if abs(det)<1e-9:continue
  dx,dy=xx-co[0,0],yy-co[0,1];a=(dx*e2[1]-dy*e2[0])/det;b=(e1[0]*dy-e1[1]*dx)/det;c=1-a-b
  # Bake a three-pixel gutter around UV triangles. Without a margin, filtered
  # texels along tiny UV islands expose the old fur/stripe colors as dark seams.
  margin_a=3*np.linalg.norm(e2)/abs(det);margin_b=3*np.linalg.norm(e1)/abs(det)
  margin_c=3*np.linalg.norm(co[2]-co[1])/abs(det)
  inside=(a>=-margin_a)&(b>=-margin_b)&(c>=-margin_c)
  a=np.maximum(a,0);b=np.maximum(b,0);c=np.maximum(c,0);norm=a+b+c;a/=norm;b/=norm;c/=norm
  p=c[:,:,None]*pts[0]+a[:,:,None]*pts[1]+b[:,:,None]*pts[2]
  tmask=(c*ta[0]+a*ta[1]+b*ta[2])*inside;bodypart=(c*ba[0]+a*ba[1]+b*ba[2])*inside
  sl=np.s_[lo[1]:hi[1]+1,lo[0]:hi[0]+1];colors=rgba[sl][:,:,:3]
  r,g,bl=[colors[:,:,k]for k in range(3)]
  hue=sm(1.15,1.45,r/np.maximum(g,.01))*sm(1.1,1.5,g/np.maximum(bl,.01))
  bodypart*=hue*.85
  colors[:]=colors*(1-bodypart[:,:,None])+orange*bodypart[:,:,None]
  # The source bakes dark fur spikes across the orange-leg/brown-paw boundary.
  # Use a short rounded cuff; keep the underside pads outside this paint mask.
  x,y,z=p[:,:,0],p[:,:,1],p[:,:,2]
  cuff=sm(.09,.13,z)*(1-sm(.32,.40,z))*sm(.13,.20,np.abs(x))*(1-sm(.60,.67,np.abs(x)))*(1-sm(.16,.28,y))*(1-tmask)*inside
  brown_foot=1-sm(.18,.205,z)
  foot_color=orange*(1-brown_foot[:,:,None])+np.array([.30,.135,.065])*brown_foot[:,:,None]
  colors[:]=colors*(1-cuff[:,:,None])+foot_color*cuff[:,:,None]
  if tmask.max()>.001:
   best=np.full(xx.shape,np.inf);u=np.zeros(xx.shape)
   for k,(start,end)in enumerate(zip(curve,curve[1:])):
    axis=end-start;f=np.clip(np.sum((p-start)*axis,axis=2)/(axis@axis),0,1);q=start+f[:,:,None]*axis
    d=np.sum((p-q)**2,axis=2);choose=d<best;u=np.where(choose,(starts[k]+f*lengths[k])/total,u);best=np.minimum(best,d)
   band=sm(.18,.205,u)*(1-sm(.36,.385,u))+sm(.57,.595,u)*(1-sm(.76,.785,u))
   color=orange*(1-band[:,:,None])+brown*band[:,:,None]
   colors[:]=colors*(1-tmask[:,:,None])+color*tmask[:,:,None];painted+=int((tmask>.8).sum())
 # Keep the complete face, bow, palms and soles inside their own UV triangles.
 protected=np.zeros((h,w),bool)
 for tri in mesh.loop_triangles:
  protected_face_hand=all(sum(v for n,v in weights[i].items()if n=='head'or n.startswith('hand.'))>.9 for i in tri.vertices)
  protected_sole=all(mesh.vertices[i].co.z<.09 and sum(v for n,v in weights[i].items()if n.startswith('foot.'))>.9 for i in tri.vertices)
  if not(protected_face_hand or protected_sole):continue
  co=np.array([uv[i].uv[:]for i in tri.loops])*[w,h]-.5
  lo=np.maximum(np.floor(co.min(0)).astype(int),0);hi=np.minimum(np.ceil(co.max(0)).astype(int),[w-1,h-1])
  if np.any(hi<lo):continue
  xx,yy=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1))
  e1,e2=co[1]-co[0],co[2]-co[0];det=e1[0]*e2[1]-e2[0]*e1[1]
  if abs(det)<1e-9:continue
  dx,dy=xx-co[0,0],yy-co[0,1];a=(dx*e2[1]-dy*e2[0])/det;b=(e1[0]*dy-e1[1]*dx)/det
  protected[lo[1]:hi[1]+1,lo[0]:hi[0]+1]|=(a>=0)&(b>=0)&(a+b<=1)
 rgba[protected]=original[protected]
 image=bpy.data.images.new('RemiSilhouetteColor',w,h,alpha=True);image.colorspace_settings.name=old.colorspace_settings.name;image.pixels.foreach_set(rgba.ravel());image.filepath_raw=str(out/'remi-basecolor.png');image.file_format='PNG';image.save()
 loaded=bpy.data.images.load(str(out/'remi-basecolor.png'),check_existing=False);loaded.pack();node.image=loaded
 return {'tailTexelSamples':painted,'changedTexels':int(np.any(np.abs(rgba-original)>1e-5,axis=2).sum()),'protectedTexels':int(protected.sum()),'protectedMaxDelta':float(np.max(np.abs(rgba[protected]-original[protected]))),'tailBands':[[.18,.385],[.57,.785]]}

def relax_hands(rig):
 scene=bpy.context.scene;rest={b.name:b.matrix_local.copy()for b in rig.data.bones};signs={}
 idle=bpy.data.actions['RemiIdle'];rig.animation_data.action=idle;scene.frame_set(int(idle.frame_range[0]))
 for side,side_sign in [('L',-1),('R',1)]:
  bone=rig.pose.bones['hand.'+side];normal=rest[bone.name].to_quaternion().inverted()@Vector((0,-1,0))
  signs[side]=max((-1,1),key=lambda sign:(bone.matrix.to_quaternion()@Quaternion((0,1,0),sign*math.radians(82))@normal).dot(Vector((-side_sign,0,0))))
 for action in list(bpy.data.actions):
  if not action.name.startswith('Remi'):continue
  rig.animation_data.action=action;start,end=map(int,action.frame_range);cache=[]
  for f in range(start,end+1):
   scene.frame_set(f);cache.append((f,{n:rig.pose.bones[n].matrix.copy()for n in ['arm.L','forearm.L','hand.L','arm.R','forearm.R','hand.R']}))
  for f,poses in cache:
   scene.frame_set(f);phase=(f-start)/max(1,end-start)
   for side in ('L','R'):
    factor=1
    if action.name=='RemiWave'and side=='R':factor=1-math.sin(math.pi*phase)**2
    # The original Repa wrist target made Remi offer both paws forwards. Lower
    # and bring the wrist back with a bounded two-bone solve before pronation.
    neutral=1 if action.name in ('RemiIdle','RemiWalk') else .55 if action.name=='RemiRun' else float(sm(.70,1,phase))if action.name=='RemiStandUp' else 1-float(sm(0,.30,phase))if action.name=='RemiSitDown'else 0
    if neutral>.0001:
     arm,fore,hand=['arm.'+side,'forearm.'+side,'hand.'+side]
     shoulder=poses[arm].translation.copy();wrist=poses[hand].translation+Vector((0,.08,-.075))
     l1=(rest[fore].translation-rest[arm].translation).length;l2=(rest[hand].translation-rest[fore].translation).length
     direction=(wrist-shoulder).normalized();distance=min((wrist-shoulder).length,l1+l2-.001);wrist=shoulder+direction*distance
     pole=Vector((-.1 if side=='L'else .1,1,0));toward=(pole-direction*pole.dot(direction)).normalized()
     along=(l1*l1-l2*l2+distance*distance)/(2*distance);elbow=shoulder+direction*along+toward*math.sqrt(max(0,l1*l1-along*along))
     corrected={}
     for name,point,tip in [(arm,shoulder,elbow),(fore,elbow,wrist)]:
      old_direction=poses[name].to_quaternion()@Vector((0,1,0));q=old_direction.rotation_difference((tip-point).normalized())@poses[name].to_quaternion()
      corrected[name]=Matrix.LocRotScale(point,q,Vector((1,1,1)))
     change=corrected[fore].to_quaternion()@poses[fore].to_quaternion().inverted()
     corrected[hand]=Matrix.LocRotScale(wrist,change@poses[hand].to_quaternion(),Vector((1,1,1)))
     for name in [arm,fore,hand]:
      a,q,s=poses[name].decompose();b,r,t=corrected[name].decompose();poses[name]=Matrix.LocRotScale(a.lerp(b,neutral),q.slerp(r,neutral),s.lerp(t,neutral))
     rig.pose.bones[arm].matrix=poses[arm];bpy.context.view_layer.update();rig.pose.bones[arm].keyframe_insert('location',frame=f);rig.pose.bones[arm].keyframe_insert('rotation_quaternion',frame=f)
    for prefix,angle in [('forearm.',48),('hand.',82)]:
     bone=rig.pose.bones[prefix+side];bone.matrix=poses[bone.name]@Quaternion((0,1,0),signs[side]*math.radians(angle)*factor).to_matrix().to_4x4();bpy.context.view_layer.update()
     bone.keyframe_insert('location',frame=f);bone.keyframe_insert('rotation_quaternion',frame=f)
  print('Relaxed palms',action.name,flush=True)
 return signs

def build(name,source,out):
 if hashlib.sha256(source.read_bytes()).hexdigest()!=INPUT_HASHES[name]:raise ValueError('Unexpected input '+name)
 bpy.ops.wm.open_mainfile(filepath=str(source));scene=bpy.context.scene
 rig=next(o for o in scene.objects if o.type=='ARMATURE');body=next(o for o in scene.objects if o.type=='MESH');mesh=body.data
 original=[v.co.copy()for v in mesh.vertices];weights=[{body.vertex_groups[g.group].name:g.weight for g in v.groups}for v in mesh.vertices]
 groups,ids,neighbors=connected_surface(mesh)
 tail=tail_membership(mesh,groups,ids,neighbors)if name=='remi'else[sum(w for n,w in d.items()if n.startswith('tail.'))for d in weights]
 # Attenuate scan-like fur relief on the lower body; preserve face and ribbon.
 points=[mesh.vertices[g[0]].co.copy()for g in groups]
 amount=[]
 for indices in groups:
  i=indices[0];p=points[ids[i]];d=weights[i]
  protection=d.get('head',0);hand=sum(w for n,w in d.items()if n.startswith('hand.'));foot=sum(w for n,w in d.items()if n.startswith('foot.'))
  limb_protection=hand*.7+foot*(.25 if name=='remi'else .7)
  amount.append((1-float(sm(.15,.6,protection)))*(1-float(sm(1.10,1.25,p.z)))*max(.30,1-limb_protection)*float(sm(.06,.18,p.z)))
 for _ in range(30 if name=='remi'else 12):
  for rate in (.48,-.46):
   updated=[p.copy()for p in points]
   for i,p in enumerate(points):
    if amount[i]>.001 and neighbors[i]:updated[i]=p.lerp(sum((points[j]for j in neighbors[i]),Vector())/len(neighbors[i]),rate*amount[i])
   points=updated
 for g,indexes in enumerate(groups):
  for i in indexes:mesh.vertices[i].co=points[g]
 if name=='repa':
  for v in mesh.vertices:
   x,y,z=v.co;d=weights[v.index]
   if tail[v.index]>.05 or d.get('head',0)>.05 or y>.25 or z>.73:continue
   leg=float(sm(.12,.22,abs(x))*(1-sm(.55,.72,z)))
   taper=.24*float(sm(.14,.27,z)*(1-sm(.48,.65,z)))*leg
   v.co.x=(x-math.copysign(.35,x))*(1-taper)+math.copysign(.35,x)
   v.co.y=-.18+(y+.18)*(1-taper*.70)
   v.co.z+=.075*float(sm(.055,.19,z)*(1-sm(.30,.67,z)))*leg
   v.co.z+=.075*float((1-sm(.12,.25,abs(x)))*sm(.24,.37,z)*(1-sm(.55,.72,z)))
 else:
  # Round the actual paw volume before turning it into a relaxed rest pose.
  for v in mesh.vertices:
   x,y,z=v.co;sign=-1 if x<0 else 1
   paw=float(sm(.66,.78,abs(x))*(1-sm(1.00,1.10,z))*sm(.54,.64,z)*(1-sm(-.10,.05,y)))*(1-tail[v.index])
   if paw>.001:
    center=Vector((sign*.85,-.32,.83));radius=Vector((.18,.185,.195));q=v.co-center;unit=Vector([q[k]/radius[k]for k in range(3)])
    if unit.length>.05:
     unit.normalize();target=center+Vector([unit[k]*radius[k]for k in range(3)])
     v.co=v.co.lerp(target,.45*paw);v.co.x+=sign*.045*paw;v.co.y+=.025*paw
  # Correct the underside of the tail as well as the visible upper curl.
  segments=[(rig.data.bones['tail.%02d'%i].head_local.copy(),rig.data.bones['tail.%02d'%i].tail_local.copy())for i in range(1,4)]
  for v in mesh.vertices:
   t=tail[v.index];d={n:w for n,w in weights[v.index].items()if not n.startswith('tail.')};total=sum(d.values())
   if t>.001:
    inv=[]
    for a,b in segments:
     ab=b-a;f=max(0,min(1,(v.co-a).dot(ab)/ab.length_squared));inv.append(1/max(.05,(v.co-a-ab*f).length)**4)
    norm=sum(inv)
    d={n:w*(1-t)/max(total,1e-8)for n,w in d.items()}
    for k,w in enumerate(inv):d['tail.%02d'%(k+1)]=t*w/norm
   else:d={n:w/max(total,1e-8)for n,w in d.items()}
   top=sorted(d.items(),key=lambda p:-p[1])[:4];norm=sum(w for _,w in top)
   for vg in body.vertex_groups:vg.remove([v.index])
   for n,w in top:
    if w>1e-7:body.vertex_groups[n].add([v.index],w/norm,'REPLACE')
 material={}
 if name=='remi':material=paint_remi(body,tail,out)
 bs=mesh.materials[0].node_tree.nodes.get('Principled BSDF');bs.inputs['Roughness'].default_value=.90
 for n in mesh.materials[0].node_tree.nodes:
  if n.type=='NORMAL_MAP':n.inputs['Strength'].default_value=0
 mesh.update();mesh.calc_loop_triangles();normals=[Vector()for _ in groups]
 for tri in mesh.loop_triangles:
  a,b,c=[mesh.vertices[i].co for i in tri.vertices];n=(b-a).cross(c-a)
  for i in tri.vertices:normals[ids[i]]+=n
 for n in normals:n.normalize()
 mesh.normals_split_custom_set([normals[ids[l.vertex_index]]for l in mesh.loops])
 turns=relax_hands(rig)if name=='remi'else{}
 rig.animation_data.action=bpy.data.actions[name.capitalize()+'Idle'];scene.frame_set(0)
 bpy.ops.object.select_all(action='DESELECT');body.select_set(True);rig.select_set(True);bpy.context.view_layer.objects.active=rig
 bpy.ops.wm.save_as_mainfile(filepath=str(out/(name+'-silhouette.blend')))
 bpy.ops.export_scene.gltf(filepath=str(out/(name+'-silhouette.glb')),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='ACTIONS',export_anim_single_armature=True,export_force_sampling=True,export_frame_range=False,export_def_bones=True,export_extras=True)
 protected=[v.index for v in mesh.vertices if weights[v.index].get('head',0)>.9]
 report={'inputSHA256':INPUT_HASHES[name],'faceMaxDelta':max((mesh.vertices[i].co-original[i]).length for i in protected),'triangles':sum(len(p.vertices)-2 for p in mesh.polygons),'changedVertices':sum((v.co-original[v.index]).length>.001 for v in mesh.vertices),'handRollSigns':turns,'materials':material,'outputSHA256':hashlib.sha256((out/(name+'-silhouette.glb')).read_bytes()).hexdigest()}
 (out/(name+'-manifest.json')).write_text(json.dumps(report,indent=2));print(name,json.dumps(report),flush=True)

if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--repa',type=Path,required=True);parser.add_argument('--remi',type=Path,required=True);parser.add_argument('--output',type=Path,required=True);parser.add_argument('--only',choices=['repa','remi'])
 args=parser.parse_args(sys.argv[sys.argv.index('--')+1:]);out=args.output.resolve();out.mkdir(parents=True,exist_ok=False)
 for name in ([args.only]if args.only else ['repa','remi']):build(name,getattr(args,name).resolve(),out)

"""Repair Remi limb weighting and paint two closed rings along each tail.

Uses preserved native inputs; new output directory only. Faces, original inputs,
movement speed and the nine action names remain separate from this local edit.
"""
import argparse
import hashlib
import heapq
import importlib.util
import json
import math
import sys
from pathlib import Path
import bpy
import numpy as np
from mathutils import Vector

sys.dont_write_bytecode=True
helper=importlib.util.spec_from_file_location('silhouette_helpers',Path(__file__).with_name('refine-character-silhouettes.py'))
helpers=importlib.util.module_from_spec(helper);helper.loader.exec_module(helpers)
sm=helpers.sm
HASHES={'repa':'77e213712dbf1ffd7ed92f126ba2be7b27014309dace4116afcdec8983be62fa','remi':'5b04148ec9f612277a95cc87f4672210874bafc5cfbb03188af74258398bb4a2'}


def weights_of(body):
 return [{body.vertex_groups[g.group].name:g.weight for g in v.groups}for v in body.data.vertices]


def surface_field(body,groups,ids,neighbors,weights):
 mesh=body.data;points=[mesh.vertices[g[0]].co.copy()for g in groups]
 tail=np.array([sum(w for n,w in weights[g[0]].items()if n.startswith('tail.'))for g in groups])
 active=tail>.025
 graph=[[(j,(points[i]-points[j]).length)for j in ns if active[j]]if active[i]else[]for i,ns in enumerate(neighbors)]
 root=[i for i,p in enumerate(points)if active[i]and(tail[i]<.55 or any(not active[j]for j in neighbors[i])or(p.x<.60 and (p-Vector((.30,.44,.48))).length<.29))]
 if len(root)<4:raise ValueError('No reliable tail root boundary')
 def distances(seeds):
  d=np.full(len(groups),np.inf);queue=[]
  for i in seeds:d[i]=0;heapq.heappush(queue,(0,i))
  while queue:
   distance,i=heapq.heappop(queue)
   if distance!=d[i]:continue
   for j,length in graph[i]:
    value=distance+length
    if value<d[j]:d[j]=value;heapq.heappush(queue,(value,j))
  return d
 near=distances(root);connected=active&np.isfinite(near)
 far=float(np.max(near[connected]));tips=np.flatnonzero(connected&(near>far*.94))
 other=distances(tips);connected&=np.isfinite(other);u=np.zeros(len(groups));u[connected]=near[connected]/np.maximum(1e-8,near[connected]+other[connected])
 rows=[];cols=[];edge=[]
 for i in np.flatnonzero(connected):
  for j,length in graph[i]:
   if connected[j]:rows.append(i);cols.append(j);edge.append(1/max(length,.005))
 rows=np.array(rows);cols=np.array(cols);edge=np.array(edge);den=np.bincount(rows,weights=edge,minlength=len(groups))
 fixed=~connected;fixed[root]=True;fixed[tips]=True
 for iteration in range(1800):
  mean=np.bincount(rows,weights=u[cols]*edge,minlength=len(groups))/np.maximum(den,1e-8)
  updated=u*.20+mean*.80;updated[fixed]=u[fixed]
  delta=float(np.max(np.abs(updated-u)));u=updated
  if delta<2e-6:break
 # Area spacing prevents a swollen tip from consuming most of the orange band.
 area=np.zeros(len(groups));mesh.calc_loop_triangles()
 for tri in mesh.loop_triangles:
  a,b,c=[mesh.vertices[i].co for i in tri.vertices];value=(b-a).cross(c-a).length/6
  for i in tri.vertices:area[ids[i]]+=value
 selected=np.flatnonzero(connected);order=selected[np.argsort(u[selected])];measure=area[order]*tail[order]
 quantile=(np.cumsum(measure)-measure*.5)/measure.sum()
 field=np.zeros(len(groups));field[selected]=np.interp(u[selected],u[order],quantile)
 field[root]=0;field[tips]=1
 report={'vertices':int(connected.sum()),'rootPins':len(root),'tipPins':len(tips),'iterations':iteration+1,'residual':delta,'disconnectedTailVertices':int((active&~connected).sum())}
 tail[active&~connected]=0
 return np.array([field[ids[v.index]]for v in mesh.vertices]),np.array([tail[ids[v.index]]for v in mesh.vertices]),report


def refine_remi(body,groups,ids,neighbors,weights):
 mesh=body.data;updated=[dict(d)for d in weights];hand_core=np.zeros(len(mesh.vertices));original=[v.co.copy()for v in mesh.vertices]
 for v in mesh.vertices:
  x,y,z=v.co;d=weights[v.index];tail=sum(w for n,w in d.items()if n.startswith('tail.'));arms=sum(w for n,w in d.items()if n.startswith(('arm.','forearm.','hand.')))
  if tail>.05 or d.get('head',0)>.05:continue
  sign=-1 if x<0 else 1
  if arms>.05:
   center=Vector((sign*.895,-.295,.83));q=v.co-center
   core=float((1-sm(1.05,1.30,math.sqrt((q.x/.185)**2+(q.z/.165)**2)))*(1-sm(-.03,.10,y)))
   hand_core[v.index]=core
   a=Vector((sign*.50,-.14,1.12));b=Vector((sign*.78,-.265,.925));axis=b-a;t=max(0,min(1,(v.co-a).dot(axis)/axis.length_squared));centre=a+axis*t
   radial=v.co-centre;radius=.185-.045*t
   if radial.length>.005:
    amount=arms*(1-core)*float(sm(.1,.3,t))*(.55 if radial.length>radius else .25)
    v.co=v.co.lerp(centre+radial.normalized()*radius,amount)
   # The Meshy arms sit about 0.10 units in front of the inherited Repa joint
   # centres. Align their rest volume with those centres before skinning it.
   v.co.y+=.10*arms
   arm=float(1-sm(.16,.40,t));hand=max(core,float(sm(.78,1.0,t)));fore=(1-arm)*(1-hand);arm*=1-hand
   norm=arm+fore+hand
   for n in list(updated[v.index]):
    if n.startswith(('arm.','forearm.','hand.')):updated[v.index].pop(n)
   side='L'if sign<0 else'R'
   for n,w in zip(['arm.','forearm.','hand.'],[arm,fore,hand]):updated[v.index][n+side]=arms*w/norm
  elif z<.70 and y<.30:
   m=float(sm(.12,.24,abs(x))*sm(.16,.24,z)*(1-sm(.54,.66,z))*(1-sm(.12,.30,y)))
   cx=sign*.36;rx=.17+.06*float(sm(.22,.52,z));ry=.22+.035*float(sm(.22,.52,z));q=Vector(((x-cx)/rx,(y+.18)/ry,0))
   if q.length>1:
    q.normalize();target=Vector((cx+q.x*rx,-.18+q.y*ry,z));v.co=v.co.lerp(target,.65*m)
   v.co.z+=.065*float((1-sm(.11,.23,abs(x)))*sm(.22,.34,z)*(1-sm(.43,.55,z)))
   leg_names=['leg.','shin.','foot.'];side='L'if sign<0 else'R'
   old=sum(w for n,w in d.items()if n.startswith(tuple(leg_names)))
   if old>.01 and z>.20:
    front_limit=1-float(sm(.30,.43,abs(y+.18)))*float(sm(.36,.55,z))
    envelope=old*front_limit
    foot=float(1-sm(.18,.30,z));shin=(1-foot)*float(1-sm(.32,.52,z));thigh=1-foot-shin
    rest={n:w for n,w in d.items()if not n.startswith(tuple(leg_names))};total=sum(rest.values())
    updated[v.index]={n:w*(1-envelope)/max(total,1e-9)for n,w in rest.items()}
    if total<1e-8:updated[v.index]['hips']=1-envelope
    for n,w in zip(leg_names,[thigh,shin,foot]):updated[v.index][n+side]=envelope*w
 # Smooth only the joint collars. Rigid palm cores and all contact soles remain
 # fixed, so smoothing cannot make the pad shape melt or the foot drift.
 bone_names=[g.name for g in body.vertex_groups];index={n:i for i,n in enumerate(bone_names)}
 values=np.array([[updated[g[0]].get(n,0)for n in bone_names]for g in groups],dtype=np.float64)
 initial=values.copy();fixed=np.ones(len(groups),bool)
 for g,vertices in enumerate(groups):
  i=vertices[0];d=weights[i];p=mesh.vertices[i].co
  limb=sum(w for n,w in d.items()if n.startswith(('arm.','forearm.','hand.','leg.','shin.')))
  if limb>.05 and d.get('head',0)<.05 and sum(w for n,w in d.items()if n.startswith('tail.'))<.05 and p.z>.20 and hand_core[i]<.9:fixed[g]=False
 for _ in range(10):
  next_values=values.copy()
  for i in np.flatnonzero(~fixed):
   ns=list(neighbors[i]);mean=values[ns].mean(axis=0)
   next_values[i]=initial[i]*.3+mean*.7
  values=next_values
 for g,vertices in enumerate(groups):
  top=np.argsort(values[g])[-4:];norm=values[g,top].sum()
  for i in vertices:
   for vg in body.vertex_groups:vg.remove([i])
   for k in top:
    if values[g,k]>1e-7:body.vertex_groups[bone_names[k]].add([i],float(values[g,k]/norm),'REPLACE')
 # Round the sculpted collars without moving either character's face or soles.
 points=[mesh.vertices[g[0]].co.copy()for g in groups]
 for _ in range(6):
  for rate in (.38,-.36):
   new=[p.copy()for p in points]
   for i in np.flatnonzero(~fixed):
    if neighbors[i]:new[i]=points[i].lerp(sum((points[j]for j in neighbors[i]),Vector())/len(neighbors[i]),rate)
   points=new
 for g,vertices in enumerate(groups):
  for i in vertices:mesh.vertices[i].co=points[g]
 return {'changedVertices':sum((v.co-original[v.index]).length>.001 for v in mesh.vertices),'smoothedJointGroups':int((~fixed).sum()),'rigidPalmVertices':int((hand_core>.9).sum())}


def raster(mesh,w,h,margin=3):
 uv=mesh.uv_layers.active.data;mesh.calc_loop_triangles()
 for tri in mesh.loop_triangles:
  indices=list(tri.vertices);co=np.array([uv[i].uv[:]for i in tri.loops])*[w,h]-.5
  lo=np.maximum(np.floor(co.min(0)).astype(int)-margin,0);hi=np.minimum(np.ceil(co.max(0)).astype(int)+margin,[w-1,h-1])
  if np.any(hi<lo):continue
  e1,e2=co[1]-co[0],co[2]-co[0];det=e1[0]*e2[1]-e2[0]*e1[1]
  if abs(det)<1e-9:continue
  xx,yy=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1));dx,dy=xx-co[0,0],yy-co[0,1]
  a=(dx*e2[1]-dy*e2[0])/det;b=(e1[0]*dy-e1[1]*dx)/det;c=1-a-b
  inside=(a>=-margin*np.linalg.norm(e2)/abs(det))&(b>=-margin*np.linalg.norm(e1)/abs(det))&(c>=-margin*np.linalg.norm(co[2]-co[1])/abs(det))
  a=np.maximum(a,0);b=np.maximum(b,0);c=np.maximum(c,0);norm=a+b+c
  yield indices,np.s_[lo[1]:hi[1]+1,lo[0]:hi[0]+1],(c/norm,a/norm,b/norm),inside


def paint(body,name,field,tail,out):
 mesh=body.data;bs=mesh.materials[0].node_tree.nodes.get('Principled BSDF');node=bs.inputs['Base Color'].links[0].from_node;old=node.image;w,h=old.size
 rgba=np.empty(w*h*4,np.float32);old.pixels.foreach_get(rgba);rgba=rgba.reshape(h,w,4);original=rgba.copy();weights=weights_of(body)
 arm=np.array([sum(v for n,v in d.items()if n.startswith(('arm.','forearm.','hand.')))for d in weights])
 paw=np.array([sum(v for n,v in d.items()if n.startswith('hand.'))for d in weights])
 orange=np.array([245,125,41])/255;brown=np.array([123,63,33])/255;glove=np.array([77,35,18])/255
 def interp(values,indices,bary):return sum(values[i]*weight for i,weight in zip(indices,bary))
 for indices,sl,bary,inside in raster(mesh,w,h):
  t=interp(tail,indices,bary)*inside
  if t.max()<.005 and(name!='remi'or max(arm[indices])<.05):continue
  colors=rgba[sl][:,:,:3]
  if name=='remi'and max(arm[indices])>.05:
   amount=interp(arm,indices,bary)*inside;hand=interp(paw,indices,bary)/np.maximum(interp(arm,indices,bary),.001);cuff=sm(.55,.88,hand)
   desired=orange*(1-cuff[:,:,None])+glove*cuff[:,:,None]
   # The existing peach 3+1 pad pixels are retained, including their soft edges.
   r,g,b=[original[sl][:,:,k]for k in range(3)];pads=sm(.70,.9,r)*sm(.23,.33,b)*sm(1.2,1.5,r/np.maximum(g,.01))
   amount*=1-pads;colors[:]=colors*(1-amount[:,:,None])+desired*amount[:,:,None]
  if t.max()>.005:
   u=interp(field,indices,bary);band=sm(.175,.19,u)*(1-sm(.375,.39,u))+sm(.585,.60,u)*(1-sm(.795,.81,u))
   desired=orange*(1-band[:,:,None])+brown*band[:,:,None];colors[:]=colors*(1-t[:,:,None])+desired*t[:,:,None]
 protected=np.zeros((h,w),bool)
 for indices,sl,_,inside in raster(mesh,w,h,margin=1):
  if max(tail[indices])<.01 and(name=='repa'or max(arm[indices])<.01):protected[sl]|=inside
 rgba[protected]=original[protected]
 image=bpy.data.images.new(name+'ClosedRings',w,h,alpha=True);image.colorspace_settings.name=old.colorspace_settings.name;image.pixels.foreach_set(rgba.ravel());image.filepath_raw=str(out/(name+'-basecolor.png'));image.file_format='PNG';image.save();loaded=bpy.data.images.load(image.filepath_raw,check_existing=False);loaded.pack();node.image=loaded
 return {'protectedTexels':int(protected.sum()),'protectedMaxDelta':float(np.max(np.abs(rgba[protected]-original[protected]))),'brownRGB':[123,63,33],'rings':[[.175,.39],[.585,.81]]}


def build(name,path,out):
 if hashlib.sha256(path.read_bytes()).hexdigest()!=HASHES[name]:raise ValueError('Unexpected input '+name)
 bpy.ops.wm.open_mainfile(filepath=str(path));body=next(o for o in bpy.context.scene.objects if o.type=='MESH');rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE');mesh=body.data
 before=[v.co.copy()for v in mesh.vertices];weights=weights_of(body);groups,ids,neighbors=helpers.connected_surface(mesh)
 limb_report=refine_remi(body,groups,ids,neighbors,weights)if name=='remi'else{}
 field,tail,field_report=surface_field(body,groups,ids,neighbors,weights_of(body))
 if field_report['disconnectedTailVertices']:
  for v in mesh.vertices:
   d={body.vertex_groups[g.group].name:g.weight for g in v.groups}
   if tail[v.index]==0 and any(n.startswith('tail.')and w>.001 for n,w in d.items()):
    keep={n:w for n,w in d.items()if not n.startswith('tail.')};total=sum(keep.values())
    if total<1e-8:keep={'hips':1};total=1
    for vg in body.vertex_groups:vg.remove([v.index])
    for n,w in keep.items():body.vertex_groups[n].add([v.index],w/total,'REPLACE')
 material=paint(body,name,field,tail,out)
 if name=='remi':
  mesh.update();mesh.calc_loop_triangles();normals=[Vector()for _ in groups]
  for tri in mesh.loop_triangles:
   a,b,c=[mesh.vertices[i].co for i in tri.vertices];n=(b-a).cross(c-a)
   for i in tri.vertices:normals[ids[i]]+=n
  for n in normals:n.normalize()
  mesh.normals_split_custom_set([normals[ids[l.vertex_index]]for l in mesh.loops])
 rig.animation_data.action=bpy.data.actions[name.capitalize()+'Idle'];bpy.context.scene.frame_set(0)
 bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);body.select_set(True);bpy.context.view_layer.objects.active=rig
 bpy.ops.wm.save_as_mainfile(filepath=str(out/(name+'-rings.blend')))
 bpy.ops.export_scene.gltf(filepath=str(out/(name+'-rings.glb')),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='ACTIONS',export_anim_single_armature=True,export_force_sampling=True,export_frame_range=False,export_def_bones=True,export_extras=True)
 face=[v.index for v in mesh.vertices if weights[v.index].get('head',0)>.9]
 report={'inputSHA256':HASHES[name],'outputSHA256':hashlib.sha256((out/(name+'-rings.glb')).read_bytes()).hexdigest(),'faceMaximumDelta':max((mesh.vertices[i].co-before[i]).length for i in face),'tailField':field_report,'limbs':limb_report,'material':material,'triangles':sum(len(p.vertices)-2 for p in mesh.polygons)}
 (out/(name+'-manifest.json')).write_text(json.dumps(report,indent=2));np.savez_compressed(out/(name+'-field.npz'),field=field,tail=tail,positions=np.array([v.co[:]for v in mesh.vertices]));print(name,json.dumps(report),flush=True)

if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--repa',type=Path,required=True);p.add_argument('--remi',type=Path,required=True);p.add_argument('--output',type=Path,required=True);p.add_argument('--only',choices=['repa','remi']);a=p.parse_args(sys.argv[sys.argv.index('--')+1:]);out=a.output.resolve();out.mkdir(parents=True,exist_ok=False)
 for name in ([a.only]if a.only else ['repa','remi']):build(name,getattr(a,name).resolve(),out)

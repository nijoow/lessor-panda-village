"""Blender: localized contour edit on an independently saved native v2 source.
Blender -b v2/NAME.blend -P shape.py -- V1_BLEND_DIR NEW_DIR [PAINT_DIR]
The original, smooth v1 skull is used ONLY as a read-only crown depth guide.
Nothing is imported into the output. All six expression offsets are preserved.
"""
import bpy,math,json,sys,hashlib
import numpy as np
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from statistics import median
sys.dont_write_bytecode=True;sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'detail'))
from export_runtime import export_rig
args=sys.argv[sys.argv.index('--')+1:];source=Path(bpy.data.filepath);v1dir,out=map(lambda p:Path(p).resolve(),args[:2]);out.mkdir(exist_ok=True,parents=True)
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE');who=rig['character'];rem=who=='Remi'
assert not (out/(who+'.blend')).exists() and not (out/(who+'.glb')).exists()
before=hashlib.sha256(source.read_bytes()).hexdigest()
assert before=={'Repa':'6364c663370f5c3aa61c38d97ffaa202212a58dd1e40841c84f41fa1d318bbbc','Remi':'78ef8673bbd03293f1b9ac108d096fd2a56478ce7f2c1cb4b787ab9b35bfa7e5'}[who]
head=next(o for o in rig.children if o.name.startswith('01'));body=next(o for o in rig.children if o.name.startswith('05'))
me=head.data;keys=me.shape_keys.key_blocks;K=len(me.vertices)
def read(group):
 a=np.empty((K,3),np.float32);group.foreach_get('co',a.ravel());return a
shapes={k.name:read(k.data) for k in keys};base=shapes['Basis'].astype(float)
fa=me.attributes['sculpt_part'];tags=head['sculpt_parts'].split(' | ');claimed=[set()for _ in me.vertices]
for f in me.polygons:
 tag=tags[fa.data[f.index].value]
 for i in f.vertices:claimed[i].add(tag)
skin={i for i,t in enumerate(claimed) if t and t.issubset({'coat','crown'})}
shell=[tuple(f.vertices)for f in me.polygons if tags[fa.data[f.index].value] in ('coat','crown','lip rolls','oral cavity')]
tree=BVHTree.FromPolygons(base.tolist(),shell)
# Match the exact top-UV allocation used by the v2 loft, including its two transition rails.
def old_crown_uv(p):return ((8.5+(.5+p[0]*.29)*1007)/2048,1-(774.5+(.54+p[1]*.31)*373)/2048)
uvs=me.uv_layers.active.data;crownFaces=[]
for f in me.polygons:
 if all(max(abs(a-b)for a,b in zip(old_crown_uv(base[i]),uvs[li].uv))<.00001 for i,li in zip(f.vertices,f.loop_indices)):crownFaces.append(f)
crown={i for f in crownFaces for i in f.vertices}
assert len(crown)>1600
with bpy.data.libraries.load(str(v1dir/(who+'.blend')),link=False) as (data,tgt):
 tgt.meshes=[n for n in data.meshes if n.startswith('01 • Head')];assert len(tgt.meshes)==1
guide=tgt.meshes[0];dome=BVHTree.FromPolygons([v.co.copy() for v in guide.vertices],[tuple(f.vertices)for f in guide.polygons])
bpy.data.meshes.remove(guide)
def taper(a,b,x):t=max(0,min(1,(x-a)/(b-a)));return t*t*(3-2*t)
def ga(x,c,s):return math.exp(-((x-c)/s)**2)
mid=.042 if rem else 0.;delta=np.zeros_like(base);oldRelief=[];newRelief=[]
# A full dome with a few overlapping short strokes. Each stroke leans with
# depth and has a longer root than tip. No grooves are cut between locks.
locks=([(-.268,.014,.033,.065,-.025,.10),(-.186,.032,.027,.075,-.020,.135),(-.077,.044,.031,.083,-.010,.16),(.019,.022,.064,.029,.013,.115),(.105,.036,.066,.026,-.014,.14),(.198,.018,.058,.024,.004,.115)]
      if not rem else [(-.225,.015,.025,.061,-.027,.11),(-.139,.030,.026,.073,-.018,.13),(-.040,.038,.029,.069,-.011,.145),(.047,.020,.051,.026,.014,.125),(.125,.027,.057,.024,-.016,.125)])
for i in crown:
 x,y,z=base[i];hit=dome.ray_cast(Vector((x,y,3.3)),Vector((0,0,-1)),2)[0]
 if hit is None:continue
 z0=hit.z;blend=taper(2.385 if not rem else 2.39,2.49,z0)*(1-taper(.36,.58,abs(x-mid)))
 if blend<=0:continue
 xx=x-mid
 support=(-.034 if not rem else -.045)+.0045*ga(xx,0,.22)*ga(y,.005,.27)
 strokes=0.
 for j,(xc,h,wl,wr,yc,length) in enumerate(locks):
  d=y-yc;q=xx-xc-(.12 if j%2 else -.17)*d
  width=wl if q<0 else wr
  strokes+=h*(1-taper(0,1,abs(q)/width))*math.exp(-(d/length)**2)
 rel=support+strokes
 delta[i,2]=blend*(z0+rel-z);oldRelief.append(z-z0);newRelief.append(z+delta[i,2]-z0)
# Work predominantly at the temples and mandibular corners. The central
# muzzle, expression meshes, upper ear sockets and ribbon contact stay fixed.
for i in skin-crown:
 x,y,z=base[i];xx=x-mid;sg=1 if xx>0 else -1;ax=abs(xx)
 if not 1.21<z<2.46:continue
 outer=taper(.544,.93,ax);band=taper(1.21,1.35,z)*(1-taper(2.20,2.46,z))
 if ax<=.48:continue
 # One local fairing sample across neighbouring meridians, with a bounded
 # influence: erase wide lateral dents, not the volume supporting the cheek.
 fair=0.
 fade=taper(1.32,1.50,z)*(1-taper(2.045,2.23,z))*(1-taper(.41,.66,abs(y)))*taper(.67,.92,ax)
 if fade>.00001:
  vals=[];weights=[]
  for dy in (-.038,0,.038):
   for dz in (-.095,-.062,-.030,0,.030,.062,.095):
    hit=tree.ray_cast(Vector((sg*2.2,y+dy,z+dz)),Vector((-sg,0,0)),4.0)[0]
    if hit and sg*(hit.x-mid)>.47:
     vals.append(hit.x);weights.append(math.exp(-.5*((dz/.05)**2+(dy/.043)**2)))
  if vals:fair=np.clip(np.average(vals,weights=weights)-x,-.027,.027)*fade
 cut=(.047*ga(z,1.83,.37)+.085*ga(z,1.45,.25)+.041*ga(z,2.04,.22))*(.96 if rem else 1)
 delta[i,0]=band*outer*(fair-sg*cut)
 delta[i,2]=.061*ga(z,1.39,.195)*taper(.51,.92,ax)*taper(1.21,1.32,z)
 # Curving the rear cheek in plan also improves the three-quarter silhouette.
 delta[i,1]=-math.copysign(.036,y)*ga(z,1.57,.29)*taper(.11,.50,abs(y))*outer*band
 # The master face is intentionally asymmetric. Fade in using both the
 # skull centre and the protected frontal feature box, also on Remi's left.
 delta[i]*=1-taper(.25,.35,-y)*(1-taper(.505,.635,abs(x)))
# Optional master-driven edition: keep the short crown, but replace the v3
# width reduction with the actual smoothed left and right MASTER boundaries.
if len(args)>3:
 profile=np.asarray(json.loads((Path(args[3])/(who+'-outline.json')).read_text()))
 edges=np.array([e.vertices[:] for e in me.edges if all(i in skin for i in e.vertices)])
 a=base[edges[:,0]];b=base[edges[:,1]];levels=np.arange(1.24,2.29,.006);limits=[]
 for zz in levels:
  ok=(a[:,2]-zz)*(b[:,2]-zz)<0;A=a[ok];B=b[ok];q=A+(B-A)*((zz-A[:,2])/(B[:,2]-A[:,2]))[:,None]
  limits.append((min(q[:,0]),max(q[:,0]),min(q[:,1]),max(q[:,1])))
 limits=np.array(limits);S=(524 if rem else 516)/2.7;cx=269 if rem else 273;fy=619 if rem else 606
 # Fit the *difference* between two silhouettes. A broad cubic correction
 # keeps the v2 cheek's continuous cross-section in depth, rather than
 # stamping an illustration's contour onto each meridian.
 fits=[]
 for side in (0,1):
  take=(levels>1.34)&(levels<2.15);zz=levels[take]
  target=(np.interp(fy-zz*S,np.arange(195,366),profile[:,side])-cx)/S
  fits.append(np.polynomial.Chebyshev.fit(zz,target-limits[take,side],3))
 for i in skin-crown:
  x,y,z=base[i];delta[i]=0
  if not 1.24<z<2.31:continue
  weight=taper(.55,.93,abs(x))*taper(1.24,1.38,z)*(1-taper(2.10,2.31,z))
  shift=float(fits[int(x>mid)](np.clip(z,1.34,2.15)))
  delta[i,0]=.075*math.tanh(shift/.075)*weight
protected=(set(range(K))-skin)|{i for i,(x,y,z) in enumerate(base) if abs(x)<.50 and y<-.35 and 1.35<z<2.2}
featureError=float(np.abs(delta[sorted(protected)]).max())
assert featureError<1e-7
for k in keys:k.data.foreach_set('co',np.asarray(shapes[k.name]+delta,dtype=np.float32).ravel())
me.vertices.foreach_set('co',np.asarray(base+delta,dtype=np.float32).ravel());me.update()
# Reserve a previously empty strip in the face tile for the fine crown nap.
# All other atlas islands, including the body and expression surfaces, keep
# their original UVs. The stripe has a solid orange gutter on every side.
if len(args)>2:
 paint=Path(args[2]).resolve();mat=me.materials[0];bs=mat.node_tree.nodes.get('Principled BSDF');node=bs.inputs['Base Color'].links[0].from_node
 oldImg=node.image;im=bpy.data.images.load(str(paint/(who+'-color.png')),check_existing=False);im.colorspace_settings.name='sRGB';im.pack();node.image=im
 if oldImg.users==0:bpy.data.images.remove(oldImg)
 for f in crownFaces:
  for li,ii in zip(f.loop_indices,f.vertices):
   x,y,_=base[ii];u=.5+x/1.64;v=.50+y/1.36
   uvs[li].uv=((102.5+max(.001,min(.999,u))*1057)/2048,1-(15.5+max(.001,min(.999,v))*111)/2048)
# Same additive displacement in every key; the original expression deltas
# and all non-head mesh datablocks are left exactly as authored.
basis=read(keys[0].data)
drift=max(float(np.max(np.abs((read(k.data)-basis)-(shapes[k.name]-shapes['Basis'])))) for k in list(keys)[1:])
assert drift<.000003
head['contour_revision']='soft-contour v3';head['contour_input_sha256']=before
rig['publication']='Soft contour v3';bpy.context.scene.frame_set(0)
bpy.ops.wm.save_as_mainfile(filepath=str(out/(who+'.blend')));export_rig(out,rig,head,body)
info={'sourceV2':before,'character':who,'morphs':[k.name for k in list(keys)[1:]],'nativeBlendSHA256':hashlib.sha256((out/(who+'.blend')).read_bytes()).hexdigest(),'glbSHA256':hashlib.sha256((out/(who+'.glb')).read_bytes()).hexdigest(),'testedKeyDeltaDeviation':drift,'maxFrontFeatureDelta':featureError,'crownMaxAboveDomeBefore':max(oldRelief),'crownMaxAboveDomeAfter':max(newRelief),'sculptedVertices':int(np.sum(np.linalg.norm(delta,axis=1)>.00001)),'crownPatchVertices':len(crown)}
(out/(who+'-detail.json')).write_text(json.dumps(info,indent=2)+'\n');print('SHAPE',info)

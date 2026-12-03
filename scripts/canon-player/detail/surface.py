"""Editable skinned surface with per-corner UVs and sparse expression deltas."""
import bpy,bmesh,math
from mathutils import Vector as V
class Surface:
 def __init__(self):self.p=[];self.f=[];self.uv=[];self.w=[];self.region=[];self.delta={}
 def v(self,p,weights,region,targets=None):
  i=len(self.p);p=V(p);self.p.append(p);self.w.append(weights if isinstance(weights,dict)else {weights:1});self.region.append(region)
  for k,t in (targets or {}).items():
   d=V(t)-p
   if d.length>1e-7:self.delta.setdefault(k,{})[i]=d
  return i
 def face(self,ids,uvs):self.f.append(tuple(ids));self.uv.append(uvs)
 def bridge(self,a,b,uvA,uvB):
  for i in range(len(a)):
   j=(i+1)%len(a);self.face([a[i],a[j],b[j],b[i]],[uvA[i],uvA[j],uvB[j],uvB[i]])
 def cap(self,row,p,w,r,us,center,targets=None):
  c=self.v(p,w,r,targets)
  for i in range(len(row)):
   j=(i+1)%len(row);self.face([row[i],row[j],c],[us[i],us[j],center])
 def finish(self,name,mat,rig):
  me=bpy.data.meshes.new(name+' • cage');me.from_pydata(self.p,[],self.f);me.update()
  o=bpy.data.objects.new(name,me);bpy.context.scene.collection.objects.link(o);me.materials.append(mat);uvs=me.uv_layers.new(name='Paint')
  for f,us in zip(me.polygons,self.uv):
   f.use_smooth=True
   for i,u in zip(f.loop_indices,us):uvs.data[i].uv=u
  bm=bmesh.new();bm.from_mesh(me);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(me);bm.free();me.update()
  groups={n:o.vertex_groups.new(name=n) for n in sorted({n for d in self.w for n in d})}
  for i,d in enumerate(self.w):
   for n,a in d.items():
    if a>1e-7:groups[n].add([i],a,'REPLACE')
  # Named face-domain sets are selection aids in Blender, not deform groups.
  labels=list(dict.fromkeys(self.region));attr=me.attributes.new('sculpt_part','INT','FACE')
  for f in me.polygons:attr.data[f.index].value=labels.index(self.region[f.vertices[0]])
  o['sculpt_parts']=' | '.join(labels)
  if self.delta:
   o.shape_key_add(name='Basis')
   for n,ds in self.delta.items():
    k=o.shape_key_add(name=n,from_mix=False)
    for i,d in ds.items():k.data[i].co=self.p[i]+d
  o.parent=rig;mod=o.modifiers.new('Character binding','ARMATURE');mod.object=rig
  return o
def sm(a,b,x):
 t=max(0,min(1,(x-a)/(b-a)));return t*t*(3-2*t)
def curve4(p,t):
 a,b,c,d=map(V,p);return (1-t)**3*a+3*(1-t)**2*t*b+3*(1-t)*t*t*c+t**3*d

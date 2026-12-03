"""Blender: replace the fused arms with closed, ring-built limbs on both characters.
Run Blender -b INPUT.blend --python-exit-code 1 -P this.py -- NEW_DIR
First run: python3 scripts/paint-forepaw-atlas.py NEW_DIR.
After this build, run finish-remi-plush-surface.py on the generated Remi blend,
then clear-character-forepaws.py on that output and the generated Repa blend.
For Remi, run rebuild-remi-tail-loops.py on the clearance output.
Use check-character-joint-loops.mjs on both final GLBs and
check-character-arm-contact.py on each final blend.
All body cut borders are closed before export. Never write to the input file.
"""
import bpy, bmesh, json, math, sys, hashlib
from pathlib import Path
import numpy as np
from mathutils import Vector, Quaternion

out=Path(sys.argv[sys.argv.index('--')+1]).resolve()
out.mkdir(parents=True,exist_ok=True)
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
body=next(o for o in bpy.context.scene.objects if o.type=='MESH' and o.find_armature()==rig)
who='Remi' if 'Remi' in body.name else 'Repa'; scene=bpy.context.scene
assert not (out/(who+'.blend')).exists()
names=[f'{j}.{s}' for s in ('L','R') for j in ('arm','forearm','hand')]
old=lambda v:{body.vertex_groups[g.group].name:g.weight for g in v.groups}
def weights(d,keys):return sum(w for n,w in d.items() if n.startswith(keys))
def smooth(x):
 x=max(0.,min(1.,x));return x*x*(3-2*x)
def material(name,color):
 m=bpy.data.materials.new(name);m.diffuse_color=(*color,1);m.use_nodes=True;b=m.node_tree.nodes.get('Principled BSDF');b.inputs['Base Color'].default_value=(*color,1);b.inputs['Roughness'].default_value=.90;return m
# Cut the fused forelimb off the lateral wall, keeping cheek, leg and tail ownership.
mesh=body.data; originalFaces=len(mesh.polygons); bm=bmesh.new();bm.from_mesh(mesh);bm.verts.ensure_lookup_table()
# Repa's imported UV islands use coincident split vertices. Weld only the
# eventual cut neighbourhood before tracing perimeters (UV lives on corners).
deform=bm.verts.layers.deform.verify()
neighbourhood=[v for v in bm.verts if .31<v.co.z<1.55 and abs(v.co.x)>.16 and v.co.y<.64] if who=='Repa' else [v for v in bm.verts if .47<v.co.z<1.42 and abs(v.co.x)>.39 and v.co.y<.36]
bmesh.ops.remove_doubles(bm,verts=neighbourhood,dist=.000025)
def bmweights(v):return {body.vertex_groups[i].name:w for i,w in v[deform].items()}
def cut(v):
 x,y,z=v.co;d=bmweights(v);a=weights(d,('arm.','forearm.','hand.'))
 return weights(d,('tail.',))<.48 and d.get('head',0)<.82 and .54<z<1.34 and (a>.41 or (abs(x)>.515 and -.59<y<.18 and z<1.28))
marked={v for v in bm.verts if cut(v)}
# Collect the perimeter before deleting interiors, including original split seams.
faces={f for f in bm.faces if any(v in marked for v in f.verts)}
border={e for f in faces for e in f.edges if any(nb not in faces for nb in e.link_faces)}
bmesh.ops.delete(bm,geom=list(faces),context='FACES')
edges=[e for e in border if e.is_valid and e.is_boundary]; borderVerts={v for e in edges for v in e.verts}
# Imported seam duplicates are welded only on this new perimeter.
weld=bmesh.ops.remove_doubles(bm,verts=list(borderVerts),dist=.000015)
edges={e for e in border if e.is_valid and e.is_boundary}
# Use the existing texture/material, sampled on the neighbouring side wall.
# Standalone solid colours have a different response to the source normal map.
uv=bm.loops.layers.uv.active
flankUV=(.81462566,.21473141) if who=='Remi' else (.66590903,.27706168)
capVerts=set()
layer=bm.verts.layers.deform.verify();spine=body.vertex_groups['spine'].index
rep=[]; capfaces=[]
while edges:
 seed=edges.pop(); chain=[seed.verts[0],seed.verts[1]]
 while chain[-1]!=chain[0]:
  choices=[e for e in chain[-1].link_edges if e in edges]
  if not choices:break
  edge=choices[0];edges.remove(edge);chain.append(edge.other_vert(chain[-1]))
 assert chain[-1]==chain[0], 'Open cut perimeter'
 chain.pop()
 ext=next(e for e in chain[0].link_edges if chain[1] in e.verts);loop=ext.link_loops[0]
 if loop.vert==chain[0]:chain.reverse()
 n=len(chain); mid=sum((v.co for v in chain),Vector())/n
 sgn=1 if mid.x>0 else -1;mid.x=sgn*min(.57,max(.43,abs(mid.x)+.023));rep.append(n)
 # Close the torso independently of the arm. Outer tangents remain soft.
 prev=chain
 for fraction in (.32,.64):
  row=[]
  for v in chain:
   pos=v.co.lerp(mid,fraction);pos.x+=sgn*.026*math.sin(math.pi*fraction);nv=bm.verts.new(pos);nv[layer][spine]=1.;row.append(nv)
  for i in range(n):capfaces.append(bm.faces.new((prev[i],prev[(i+1)%n],row[(i+1)%n],row[i])))
  prev=row
 center=bm.verts.new(mid);center[layer][spine]=1.
 for i in range(n):capfaces.append(bm.faces.new((prev[i],prev[(i+1)%n],center)))
for f in capfaces:
 f.material_index=0;f.smooth=True;capVerts.update(f.verts)
 for loop in f.loops:loop[uv].uv=flankUV
# Relax the new rim together with two adjacent rows, only around the cut.
rim=set(capVerts); outer={e.other_vert(v) for v in rim for e in v.link_edges}-rim
def free(v):
 d=bmweights(v);return not v.is_boundary and d.get('head',0)<.12 and weights(d,('tail.',))<.12 and .54<v.co.z<1.30
local={v for v in rim|outer if free(v)}; origins={v:v.co.copy() for v in local}
for _ in range(8):
 targets={}
 for v in local:
  ns=[e.other_vert(v).co for e in v.link_edges];mean=sum(ns,Vector())/max(1,len(ns));step=(mean-v.co)*(.48 if v in rim else .2);p=v.co+step;dr=p-origins[v]
  if dr.length>.082:p=origins[v]+dr.normalized()*.082
  targets[v]=p
 for v,p in targets.items():v.co=p
bm.to_mesh(mesh);bm.free();mesh.update()
if mesh.has_custom_normals:
 ns=[(0,0,0) if .49<abs(mesh.vertices[l.vertex_index].co.x)<.75 and .54<mesh.vertices[l.vertex_index].co.z<1.31 else n.vector[:] for l,n in zip(mesh.loops,mesh.corner_normals)]
 mesh.normals_split_custom_set(ns)
for v in mesh.vertices:
 d=old(v);arm=weights(d,('arm.','forearm.','hand.'))
 if arm>0:
  for n in names:
   if n in d:body.vertex_groups[n].remove([v.index])
  body.vertex_groups['spine'].add([v.index],d.get('spine',0)+arm,'REPLACE')

# Anatomical landmarks are now explicit; forearm rotation cannot drag the trunk.
land=np.array([[.485,-.126,1.228],[.643,-.118,.985],[.695,-.176,.787],[.709,-.208,.603]])
bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
for side,s in [('L',-1),('R',1)]:
 for j,n in enumerate(('arm','forearm','hand')):
  b=rig.data.edit_bones[n+'.'+side];b.use_connect=False;b.head=land[j]*[s,1,1];b.tail=land[j+1]*[s,1,1];b.roll=0
bpy.ops.object.mode_set(mode='OBJECT')
for n in names:
 for c in list(rig.pose.bones[n].constraints):rig.pose.bones[n].constraints.remove(c)
# Rounded shoulder cap, deltoid, three elbow support rings, wrist and a domed paw.
# Radius in the frontal plane and depth are independent; the paw is deeper than wide.
rings=[(-.17,.025,.031),(-.12,.085,.095),(-.04,.128,.14),(.05,.145,.156),(.18,.148,.16),(.31,.14,.151),(.38,.133,.144),(.43,.132,.142),(.48,.132,.144),(.55,.129,.144),(.63,.120,.143),(.71,.114,.140),(.79,.122,.151),(.85,.126,.154),(.91,.118,.144),(.96,.091,.116),(.99,.052,.073)]
jpar=[0,.418,.735,1]; count=32
armMat=material(who+' forepaw',(.7,.22,.04));bs=armMat.node_tree.nodes.get('Principled BSDF');img=bpy.data.images.load(str(out/(who+'-paw.png')));img.pack();node=armMat.node_tree.nodes.new('ShaderNodeTexImage');node.image=img;armMat.node_tree.links.new(node.outputs['Color'],bs.inputs['Base Color'])
limbs=[]
for side,s in [('L',-1),('R',1)]:
 def center(t):
  i=0 if t<jpar[1] else 1 if t<jpar[2] else 2
  h=jpar[i+1]-jpar[i];a=(t-jpar[i])/h
  p0,p1=land[i],land[i+1]
  tangent=lambda k:(land[min(k+1,3)]-land[max(k-1,0)])/(jpar[min(k+1,3)]-jpar[max(k-1,0)])
  if a<0:v=p0+a*h*tangent(i)
  else:v=(2*a**3-3*a*a+1)*p0+(a**3-2*a*a+a)*h*tangent(i)+(-2*a**3+3*a*a)*p1+(a**3-a*a)*h*tangent(i+1)
  return Vector(v*[s,1,1])
 verts=[];faces=[];uvfaces=[];ringsW=[]
 for t,rx,ry in rings:
  axis=((center(1)-center(0)).normalized()*.65+(center(t+.02)-center(t-.02)).normalized()*.35).normalized();ex=Vector((s,0,0));ex=(ex-axis*axis.dot(ex)).normalized();ey=axis.cross(ex).normalized()*(-s)
  for k in range(count):
   a=2*math.pi*k/count;verts.append(center(t)+ex*rx*math.cos(a)+ey*ry*math.sin(a))
  e=smooth((t-.18)/.49);w=smooth((t-.63)/.20);ringsW.append([1-e,e*(1-w),e*w])
 def face(ids,uv):
  if s<0:ids=ids[::-1];uv=uv[::-1]
  faces.append(ids);uvfaces.append(uv)
 for j in range(len(rings)-1):
  for k in range(count):
   h=(k+1)%count;a=j*count;b=a+count;u=k/count;v=(k+1)/count;t=(rings[j][0]+.2)/1.22;tt=(rings[j+1][0]+.2)/1.22
   face([a+k,b+k,b+h,a+h],[(u,t),(u,tt),(v,tt),(v,t)])
 for j,t,isTop in [(0,-.18,True),(len(rings)-1,1,False)]:
  tip=len(verts);verts.append(center(t));v=(rings[j][0]+.2)/1.22
  for k in range(count):
   h=(k+1)%count;ids=[j*count+k,j*count+h,tip];uv=[(k/count,v),((k+1)/count,v),((k+.5)/count,(t+.2)/1.22)]
   face(ids if isTop else ids[::-1],uv if isTop else uv[::-1])
 me=bpy.data.meshes.new(who+' '+side+' joint loops');me.from_pydata(verts,[],faces);me.update()
 ob=bpy.data.objects.new(who+' sleeve.'+side,me);scene.collection.objects.link(ob);me.materials.append(armMat);me.uv_layers.new(name='Forepaw UV')
 for f,uv in zip(me.polygons,uvfaces):
  f.use_smooth=True
  for li,p in zip(f.loop_indices,uv):me.uv_layers.active.data[li].uv=p
 # Check winding on the outward wall; both sides must export with proper normals.
 if me.polygons[0].normal.x*s<0:me.flip_normals()
 g=[ob.vertex_groups.new(name=n+'.'+side) for n in ['arm','forearm','hand']]
 for j,ws in enumerate(ringsW):
  for vg,w in zip(g,ws):
   if w>0:vg.add(list(range(j*count,(j+1)*count)),w,'REPLACE')
 g[0].add([len(verts)-2],1,'REPLACE');g[2].add([len(verts)-1],1,'REPLACE')
 ob.parent=rig;mod=ob.modifiers.new('Skin','ARMATURE');mod.object=rig;limbs.append(ob)

# Reauthor the six arm channels in each clip, keeping leg, spine and tail tracks.
def rot(axis,deg):return Quaternion(Vector(axis),math.radians(deg))
for a in bpy.data.actions:
 rig.animation_data.action=a;slot=rig.animation_data.action_slot
 for lay in a.layers:
  for st in lay.strips:
   bag=st.channelbag(slot)
   if bag:
    for fc in list(bag.fcurves):
     if any(fc.data_path.startswith('pose.bones["'+n+'"]') for n in names):bag.fcurves.remove(fc)
 st,en=map(int,a.frame_range);kind=a.name[len(who):]
 for f in sorted(set([st,en,*range(st,en+1,max(1,round((en-st)/40)))])):
  scene.frame_set(f);t=(f-st)/(en-st);sn=math.sin(2*math.pi*t);ft=rig.pose.bones['foot.R'].matrix.translation.y-rig.pose.bones['foot.L'].matrix.translation.y
  sit=1 if kind=='Sit' else smooth(t) if kind=='SitDown' else 1-smooth(t) if kind=='StandUp' else 0
  for side,s in [('L',-1),('R',1)]:
   sw=0;el=0;ab=0;wr=0
   if kind in ('Walk','Run'):
    sw=np.clip(-s*ft*(60 if kind=='Run' else 43),-43,43);el=-max(0,-sw)*(.19 if kind=='Run' else .42)-(6 if kind=='Run' else 4);ab=-s*(4 if kind=='Run' else 2)
   elif kind=='Wave' and side=='R':
    env=smooth(t/.22)*smooth((1-t)/.22);ab=-s*(85+8*math.sin(6*math.pi*t))*env;el=-10*env;wr=9*math.sin(6*math.pi*t)*env
   elif kind=='Dance':ab=-s*(16+13*s*sn);sw=13*s*sn;el=-10
   elif kind=='Jump':sw=-30*math.sin(math.pi*t);ab=-s*21*math.sin(math.pi*t)
   elif sit:sw=-42*sit;el=-20*sit;ab=-s*5*sit
   else:sw=1.6*sn
   for joint,offset in zip(('arm','forearm','hand'),(rot((1,0,0),sw)@rot((0,1,0),ab),rot((1,0,0),el),rot((0,1,0),wr))):
    pb=rig.pose.bones[joint+'.'+side];b=pb.bone.matrix_local.to_quaternion();pb.rotation_mode='QUATERNION';pb.location=(0,0,0);pb.scale=(1,1,1);pb.rotation_quaternion=b.inverted()@offset@b;pb.keyframe_insert(data_path='rotation_quaternion',frame=f,group=pb.name)
rig.animation_data.action=bpy.data.actions[who+'Idle'];scene.frame_set(0)
bpy.ops.object.select_all(action='DESELECT')
for o in [body,rig,*limbs]:o.select_set(True)
bpy.context.view_layer.objects.active=rig
assert len(rep)>=2 and len(capfaces)>0
summary={'character':who,'input':bpy.data.filepath,'cutFaces':originalFaces-len(mesh.polygons)+len(capfaces),'closedPerimeters':rep,'flankFaces':len(capfaces),'quadsPerArm':(len(rings)-1)*count,'ringsPerArm':len(rings),'meshBody':body.name,'skinRig':rig.name,'armRings':rings,'inputSha256':hashlib.sha256(Path(bpy.data.filepath).read_bytes()).hexdigest()}
bpy.ops.wm.save_as_mainfile(filepath=str(out/(who+'.blend')))
bpy.ops.export_scene.gltf(filepath=str(out/(who+'.glb')),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='ACTIONS',export_force_sampling=True,export_frame_step=2,export_def_bones=True,export_extras=True)
summary['outputSha256']=hashlib.sha256((out/(who+'.glb')).read_bytes()).hexdigest();(out/(who+'.json')).write_text(json.dumps(summary,indent=2))

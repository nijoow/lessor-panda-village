"""Blender -b clearance/Remi.blend -P this.py -- NEW_DIR.
Rebuild the complete tail as a closed, three-bone loft with continuous bands.
The rounded root overlaps the closed rump; nothing attaches to the paw.
"""
import bpy,bmesh,numpy as np,sys,math,json,hashlib
from mathutils import Vector
from pathlib import Path
out=Path(sys.argv[-1]).resolve();out.mkdir(exist_ok=True,parents=True);assert not (out/'Remi.blend').exists()
body=bpy.data.objects['RemiBody'];rig=bpy.data.objects['RemiSkeleton'];me=body.data
bm=bmesh.new();bm.from_mesh(me);deform=bm.verts.layers.deform.verify();uv=bm.loops.layers.uv.active
idx={g.name:g.index for g in body.vertex_groups}
# The old tail intersects the haunch on the bind mesh. Keep the face, belly,
# soles and the new arm meshes; remove the displaced tail and its attachment.
bmesh.ops.remove_doubles(bm,verts=[v for v in bm.verts if v.co.x>-.10 and v.co.y>-.26 and v.co.z<1.60],dist=.000025)
def member(v):
 x,y,z=v.co;w=v[deform];head=w.get(idx['head'],0);old=sum(w.get(idx[n],0)for n in ('tail.01','tail.02','tail.03'))
 if head>.75 or z>1.52:return False
 return old>.2 or (y>.285 and x>.29 and z<1.21) or (x>.625 and y>-.02 and z<1.3) or (x>.72 and z<1.26 and y>-.25)
drop={v for v in bm.verts if member(v)};faces={f for f in bm.faces if any(v in drop for v in f.verts) or (f.material_index>0 and min(l[uv].uv.y for l in f.loops)>.69)}
removed=len(faces);edges={e for f in faces for e in f.edges if any(nb not in faces for nb in e.link_faces)}
bmesh.ops.delete(bm,geom=list(faces),context='FACES');edges={e for e in edges if e.is_valid and e.is_boundary};caps=[];loops=[]
while edges:
 e=edges.pop();row=list(e.verts)
 while row[0]!=row[-1]:
  es=[e for e in row[-1].link_edges if e in edges]
  if not es:raise ValueError('Old tail cut left open')
  e=es[0];edges.remove(e);row.append(e.other_vert(row[-1]))
 row.pop();n=len(row);loops.append(n);a,b=row[:2];edge=next(e for e in a.link_edges if b in e.verts)
 if edge.link_loops[0].vert==a:row.reverse()
 mid=sum((v.co for v in row),Vector())/n;mid.y=min(.47,mid.y+.025)
 previous=row
 for t in (.32,.67):
  ring=[]
  for v in row:
   pt=v.co.lerp(mid,t);pt.y+=.018*math.sin(math.pi*t);nv=bm.verts.new(pt);nv[deform][idx['hips']]=1;ring.append(nv)
  for k in range(n):caps.append(bm.faces.new((previous[k],previous[(k+1)%n],ring[(k+1)%n],ring[k])))
  previous=ring
 cen=bm.verts.new(mid);cen[deform][idx['hips']]=1
 for k in range(n):caps.append(bm.faces.new((previous[k],previous[(k+1)%n],cen)))
for f in caps:
 f.smooth=True;f.material_index=0
 for l in f.loops:l[uv].uv=(.81462566,.21473141)
# Fair the sole rump loop to its surrounding wall. Do not let tiny strands
# of the retired tail or the leg rig pull this closed surface out in profile.
patch={v for f in caps for v in f.verts}
outer={e.other_vert(v) for v in patch for e in v.link_edges}-patch
ring={v for v in patch|outer if not v.is_boundary and v[deform].get(idx['head'],0)<.1}
base={v:v.co.copy() for v in ring}
for _ in range(14):
 nxt={}
 for v in ring:
  ns=[e.other_vert(v).co for e in v.link_edges];q=v.co.lerp(sum(ns,Vector())/len(ns),.51 if v in patch else .25)
  # Flatten only protrusions in longitudinal depth. The replacement tail root
  # covers this side of the rump; avoid leaving a second projecting stub.
  q.y=min(q.y,.43) if v in patch else q.y
  d=q-base[v];nxt[v]=base[v]+d.normalized()*min(d.length,.22) if d.length else q
 for v,q in nxt.items():v.co=q
for v in ring:
 tailnames=[idx[n]for n in ('tail.01','tail.02','tail.03')];left=sum(v[deform].get(i,0) for i in tailnames)
 for i in tailnames:
  if i in v[deform]:del v[deform][i]
 if left:v[deform][idx['hips']]=v[deform].get(idx['hips'],0)+left
bm.to_mesh(me);bm.free();me.update()
# Profile guides in rear three-quarter space: narrow at the attachment,
# fuller toward the curled tip. Hermite sections turn continuously in 3D.
guides=np.array([[.20,.34,.635,.065],[.30,.44,.56,.126],[.49,.61,.445,.196],[.75,.72,.395,.245],[1.01,.78,.415,.289],[1.25,.80,.53,.33],[1.435,.77,.735,.36],[1.48,.73,.957,.35],[1.49,.705,1.125,.279],[1.45,.695,1.25,.17],[1.43,.695,1.306,.064],[1.424,.695,1.315,.010]])
tg=np.array([0,.07,.16,.27,.39,.51,.63,.75,.85,.93,.985,1])
def interpolate(t):
 if t>=.75:
  # Angle parametrisation yields a true domed cap with one continuous axis.
  q=(t-.75)/.25*math.pi/2
  return np.array([1.48-.018*math.sin(q),.73-.025*math.sin(q),.957+.335*math.sin(q),max(.004,.35*math.cos(q))])
 i=max(0,min(len(tg)-2,np.searchsorted(tg,t,side='right')-1));h=tg[i+1]-tg[i];u=(t-tg[i])/h
 def slope(j):
  a=max(0,j-1);b=min(len(tg)-1,j+1);return (guides[b]-guides[a])/(tg[b]-tg[a])
 return (2*u**3-3*u*u+1)*guides[i]+(u**3-2*u*u+u)*h*slope(i)+(-2*u**3+3*u*u)*guides[i+1]+(u**3-u*u)*h*slope(i+1)
tvals=sorted(set([0,1,*np.linspace(0,1,43),*.5*(tg[:-1]+tg[1:]),*tg]));N=32
verts=[];faces=[];coords=[]
def add(ids,uvs):faces.append(ids);coords.append(uvs)
for t in tvals:
 *pt,rad=interpolate(t);axis=Vector(interpolate(min(1,t+.002))[:3]-interpolate(max(0,t-.002))[:3]).normalized()
 y=Vector((0,1,0));yd=(y-axis*y.dot(axis)).normalized();outside=yd.cross(axis).normalized()
 for k in range(N):
  a=math.tau*k/N;verts.append(Vector(pt)+yd*rad*.91*math.cos(a)+outside*rad*math.sin(a))
for j,(t,u) in enumerate(zip(tvals,tvals[1:])):
 for k in range(N):
  h=(k+1)%N;a=j*N;b=a+N
  add([a+k,b+k,b+h,a+h],[(t,.75),(u,.75),(u,.75),(t,.75)])
for j,t in [(0,0),(len(tvals)-1,1)]:
 tip=len(verts);verts.append(Vector(interpolate(t)[:3]))
 for k in range(N):
  ids=[j*N+k,j*N+(k+1)%N,tip];add(ids if t==0 else ids[::-1],[(t,.75)]*3)
m=bpy.data.meshes.new('Remi curved tail rings');m.from_pydata(verts,[],faces);m.update();ob=bpy.data.objects.new('Remi curved tail',m);bpy.context.scene.collection.objects.link(ob);m.materials.append(me.materials[-1]);m.uv_layers.new(name='Continuous bands')
for f,us in zip(m.polygons,coords):
 f.use_smooth=True
 for li,pt in zip(f.loop_indices,us):m.uv_layers.active.data[li].uv=pt
# Use the direction from centerline to the outer wall to verify both winding and shading.
j=len(tvals)//2;normal=Vector(verts[j*N])-Vector(interpolate(tvals[j])[:3])
if m.polygons[j*N].normal.dot(normal)<0:m.flip_normals()
g=[ob.vertex_groups.new(name=n) for n in ('hips','tail.01','tail.02','tail.03')]
def sm(t):t=max(0,min(1,t));return t*t*(3-2*t)
for j,t in enumerate(tvals):
 a=sm(t/.2);b=sm((t-.22)/.30);c=sm((t-.50)/.27)
 for vg,w in zip(g,[1-a,a*(1-b),a*b*(1-c),a*b*c]):
  if w>0:vg.add(list(range(j*N,(j+1)*N)),w,'REPLACE')
g[0].add([len(verts)-2],1,'REPLACE');g[-1].add([len(verts)-1],1,'REPLACE')
ob.parent=rig;mod=ob.modifiers.new('Tail skin','ARMATURE');mod.object=rig
sc=bpy.context.scene;rig.animation_data.action=bpy.data.actions['RemiIdle'];sc.frame_set(0);bpy.ops.object.select_all(action='DESELECT')
for o in sc.objects:
 if o==rig or(o.type=='MESH' and o.find_armature()==rig):o.select_set(True)
bpy.context.view_layer.objects.active=rig;bpy.ops.wm.save_as_mainfile(filepath=str(out/'Remi.blend'))
bpy.ops.export_scene.gltf(filepath=str(out/'Remi.glb'),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='ACTIONS',export_force_sampling=True,export_frame_step=2,export_def_bones=True,export_extras=True)
(out/'tail.json').write_text(json.dumps({'oldFacesRemoved':removed,'closedPerimeters':loops,'rings':len(tvals),'quads':(len(tvals)-1)*N,'sha256':hashlib.sha256((out/'Remi.glb').read_bytes()).hexdigest()},indent=2))

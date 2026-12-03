"""Blender 5.1: --background --python scripts/build-player-volume-review.py -- --source source.glb --output .local-review/volume-build
Development art/motion candidate only; does not change production assets or physics.
"""
import bpy,bmesh,pathlib,math,json,numpy as np
from mathutils import Vector,kdtree
import argparse,sys,hashlib
args=argparse.ArgumentParser(description='Build the unapproved Repa volume/motion review from the preserved second Meshy source.')
args.add_argument('--source',required=True,type=pathlib.Path);args.add_argument('--output',required=True,type=pathlib.Path)
a=args.parse_args(sys.argv[sys.argv.index('--')+1:])
if hashlib.sha256(a.source.read_bytes()).hexdigest()!='3aac6f4ddd8e6adccc75365bec80872e117c576fa1f0948db336d5bf7e8afb83':raise ValueError('Unexpected source; preserve the approved second Meshy file.')
D=a.output.resolve();D.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=str(a.source))
obs=[o for o in bpy.context.scene.objects if o.type=='MESH'];points=[o.matrix_world@v.co for o in obs for v in o.data.vertices]
lo=Vector(tuple(min(p[k] for p in points) for k in range(3)));hi=Vector(tuple(max(p[k] for p in points) for k in range(3)));factor=2.713/(hi.z-lo.z);center=Vector(((lo.x+hi.x)/2,(lo.y+hi.y)/2,lo.z))
for o in obs:
 for v in o.data.vertices:v.co=(o.matrix_world@v.co-center)*factor
 o.matrix_world.identity()
 for poly in o.data.polygons:poly.use_smooth=True
body=next(o for o in bpy.data.objects if o.type=='MESH');body.name='RepaV6Body';m=body.data
# Connected shells identify head separately from body; preserve UVs, normals and source copies.
bm=bmesh.new();bm.from_mesh(m);bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.0001);bm.verts.ensure_lookup_table();remaining=set(bm.verts);comps=[]
while remaining:
 seed=remaining.pop();ids=[seed];todo=[seed]
 while todo:
  v=todo.pop()
  for e in v.link_edges:
   q=e.other_vert(v)
   if q in remaining:remaining.remove(q);ids.append(q);todo.append(q)
 comps.append(ids)
comps.sort(key=lambda c:-len(c));tree=kdtree.KDTree(len(bm.verts));mapping={}
for c,ids in enumerate(comps):
 for v in ids:tree.insert(v.co,v.index);mapping[v.index]=c
tree.balance();parts=[mapping[tree.find(v.co)[1]] for v in m.vertices];bm.free();original=[v.co.copy() for v in m.vertices]
def sm(a,b,x):t=max(0,min(1,(x-a)/(b-a)));return t*t*(3-2*t)
def tailcenter(t):return Vector((.90*sm(0,1,t),.30+.26*math.sin(math.pi*t)+.05*t,.62+.43*sm(0,1,t)))
for v,c,p in zip(m.vertices,parts,original):
 q=p.copy()
 if c==0:
  # Round posterior silhouette, shorten tall crown leaf and broaden lower cheek volume.
  if p.y>-.05:q.y+=.07*math.exp(-(p.x/.7)**2-((p.z-2.0)/.45)**2)
  if p.z>2.44 and abs(p.x)<.40:q.z=2.44+(p.z-2.44)*.55
  g=math.exp(-((abs(p.x)-.7)/.3)**2-((p.z-1.55)/.2)**2);q.x+=math.copysign(.025*g,p.x)
 if c==1 and p.y>.35 and p.z<.90:
  t=max(0,min(1,(p.y-.30)/(.98724-.30)));ctr=tailcenter(t);tan=(tailcenter(min(1,t+.001))-tailcenter(max(0,t-.001))).normalized();u=Vector((tan.y,-tan.x,0)).normalized();w=u.cross(tan).normalized();rad=1-.12*sm(0,1,t);target=ctr+u*p.x*rad+w*(p.z-.62)*rad;blend=sm(.07,.24,t)*(1-sm(.84,.90,p.z));q=q.lerp(target,blend)
 q.y+=.22;v.co=q
m.update()
# Paint rear body only by rasterizing source-space triangles into the existing UV atlas.
mat=m.materials[0];bs=mat.node_tree.nodes.get('Principled BSDF');tex=bs.inputs['Base Color'].links[0].from_node.image;W,H=tex.size;rgba=np.array(tex.pixels[:],np.float32).reshape(H,W,4);backmask=np.zeros((H,W),np.float32);pawmask=np.zeros_like(backmask);tailmask=np.zeros_like(backmask);uv=m.uv_layers.active.data;m.calc_loop_triangles()
def ns(a,b,x):t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
for tri in m.loop_triangles:
 if any(parts[i]!=1 for i in tri.vertices):continue
 pts=np.array([original[i][:] for i in tri.vertices]);co=np.array([uv[i].uv[:] for i in tri.loops])*[W,H]-.5;lo=np.maximum(np.floor(co.min(0)).astype(int),0);hi=np.minimum(np.ceil(co.max(0)).astype(int),[W-1,H-1]);X,Y=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1));v0=co[1]-co[0];v1=co[2]-co[0];det=v0[0]*v1[1]-v1[0]*v0[1]
 if abs(det)<1e-8:continue
 dx=X-co[0,0];dy=Y-co[0,1];a=(dx*v1[1]-v1[0]*dy)/det;c=(v0[0]*dy-dx*v0[1])/det;d=1-a-c;inside=(a>=-1e-5)&(c>=-1e-5)&(d>=-1e-5);P=d[:,:,None]*pts[0]+a[:,:,None]*pts[1]+c[:,:,None]*pts[2];sl=np.s_[lo[1]:hi[1]+1,lo[0]:hi[0]+1]
 # Arm envelope is explicitly excluded from the posterior torso repaint.
 back=ns(-.14,.03,P[:,:,1])*(1-ns(.48,.65,abs(P[:,:,0])))*(1-ns(1.24,1.40,P[:,:,2]))*(1-ns(.28,.40,P[:,:,1]))
 tailroot=ns(.28,.42,P[:,:,1])*(1-ns(.45,.60,P[:,:,1]))*(1-ns(.82,.95,P[:,:,2]));paw=np.maximum(ns(.80,.94,abs(P[:,:,0]))*(1-ns(.95,1.12,P[:,:,2])),1-ns(.19,.28,P[:,:,2]))
 for mask,val in [(backmask,back),(pawmask,paw),(tailmask,tailroot)]:mask[sl]=np.maximum(mask[sl],np.where(inside,val,0))
for _ in range(5):
 backmask=np.maximum.reduce([backmask,np.roll(backmask,1,0),np.roll(backmask,-1,0),np.roll(backmask,1,1),np.roll(backmask,-1,1)])
 tailmask=np.maximum.reduce([tailmask,np.roll(tailmask,1,0),np.roll(tailmask,-1,0),np.roll(tailmask,1,1),np.roll(tailmask,-1,1)])
R,G,Bc=rgba[:,:,0].copy(),rgba[:,:,1].copy(),rgba[:,:,2].copy();orange=(R>G*1.25)&(G>Bc*1.15)&(R>.3);brown=(R<.50)&(R>G*1.15);cream=(R>.65)&(G>.60)&(Bc>.45)
# Preserve source fur shading but warm the near-black paws. Rear color remains a proposed interpretation.
shade=.78+.22*R;dark=np.array([.42,.245,.15])[None,None,:]*shade[:,:,None];mask=np.maximum(backmask,tailmask);rgba[:,:,:3]=rgba[:,:,:3]*(1-mask[:,:,None])+dark*mask[:,:,None]
mask=pawmask*brown;warm=np.array([.39,.23,.15])[None,None,:]*(.75+.5*R[:,:,None]);rgba[:,:,:3]=rgba[:,:,:3]*(1-mask[:,:,None])+warm*mask[:,:,None]
rgba[cream,0]=np.minimum(1,rgba[cream,0]*.99);rgba[cream,1]*=.96;rgba[cream,2]*=.90
new=bpy.data.images.new('RepaV6Color',W,H,alpha=True);new.pixels.foreach_set(rgba.ravel());new.filepath_raw=str(D/'v6-basecolor.png');new.file_format='PNG';new.save();new.pack();bs.inputs['Base Color'].links[0].from_node.image=new;bs.inputs['Roughness'].default_value=.9
for node in mat.node_tree.nodes:
 if node.type=='NORMAL_MAP':node.inputs['Strength'].default_value=.35
# Articulated rig matched to this new mesh, independently from the earlier 19-bone study.
ad=bpy.data.armatures.new('RepaV6Skeleton');rig=bpy.data.objects.new('RepaV6Skeleton',ad);bpy.context.collection.objects.link(rig);bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT');eb=ad.edit_bones;spec={}
def bone(name,a,b,parent=None):
 q=eb.new(name);q.head=a;q.tail=b
 if parent:q.parent=eb[parent]
 spec[name]={'head':list(a),'tail':list(b),'parent':parent};return q
bone('root',(0,0,0),(0,0,.15));bone('hips',(0,0,.58),(0,0,.97),'root');bone('spine',(0,0,.97),(0,0,1.40),'hips');bone('head',(0,0,1.40),(0,0,2.1),'spine')
for sign,side in [(-1,'L'),(1,'R')]:
 bone('arm.'+side,(sign*.49,.01,1.24),(sign*.75,-.04,1.04),'spine');bone('forearm.'+side,(sign*.75,-.04,1.04),(sign*.95,-.08,.87),'arm.'+side);bone('hand.'+side,(sign*.95,-.08,.87),(sign*1.075,-.11,.79),'forearm.'+side)
 bone('leg.'+side,(sign*.33,0,.58),(sign*.36,-.045,.35),'hips');bone('shin.'+side,(sign*.36,-.045,.35),(sign*.37,0,.14),'leg.'+side);bone('foot.'+side,(sign*.37,0,.14),(sign*.37,-.25,.10),'shin.'+side)
for i in range(4):
 a=tailcenter(i/4)+Vector((0,.22,0));c=tailcenter((i+1)/4)+Vector((0,.22,0));bone('tail.%02d'%(i+1),a,c,'hips' if i==0 else 'tail.%02d'%i)
bpy.ops.object.mode_set(mode='OBJECT')
for v,c,p in zip(m.vertices,parts,original):
 q=v.co;weights={}
 if c!=1:weights={'head':1}
 elif p.y>.35 and p.z<.90:
  t=max(0,min(1,(p.y-.30)/(.98724-.30)))*4;idx=min(3,int(t));f=t-idx;blend=sm(.35,.48,p.y)*(1-sm(.84,.90,p.z));weights={'hips':1-blend,'tail.%02d'%(idx+1):blend*(1-f) if idx<3 else blend}
  if idx<3:weights['tail.%02d'%(idx+2)]=blend*f
 else:
  arm=sm(.43,.67,abs(p.x))*sm(.60,.77,p.z);leg=max((1-sm(.28,.50,p.z))*sm(.10,.23,abs(p.x))*(1-sm(.05,.22,p.y)),(1-sm(.14,.27,p.z))*(1-sm(.05,.22,p.y)));side='L' if p.x<0 else 'R'
  if arm>.001:
   along=sm(.63,.81,abs(p.x));hand=sm(.89,1.01,abs(p.x));weights.update({'arm.'+side:arm*(1-along),'forearm.'+side:arm*along*(1-hand),'hand.'+side:arm*along*hand})
  rest=1-arm
  if leg>.001:
   foot=1-sm(.17,.26,p.z);shin=1-sm(.29,.45,p.z);weights.update({'leg.'+side:rest*leg*(1-shin),'shin.'+side:rest*leg*shin*(1-foot),'foot.'+side:rest*leg*shin*foot})
  torso=rest*(1-leg);spine=sm(.75,1.25,p.z);weights.update({'hips':torso*(1-spine),'spine':torso*spine})
 total=sum(weights.values())
 for n,w in weights.items():
  if w>1e-6:
   g=body.vertex_groups.get(n) or body.vertex_groups.new(name=n);g.add([v.index],w/total,'REPLACE')
bm=bmesh.new();bm.from_mesh(m);bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.00001)
edges=[e for e in bm.edges if all(v.co.z<1.35 and v.co.y<.55 for v in e.verts)];bmesh.ops.subdivide_edges(bm,edges=edges,cuts=1,use_grid_fill=True)
layer=bm.verts.layers.deform.active
for iteration in range(5):
 updates={}
 for v in bm.verts:
  if v.co.z<.13 or v.co.z>1.35 or v.co.y>.55:continue
  ns=[e.other_vert(v) for e in v.link_edges];values={}
  for q in ns:
   for group,w in q[layer].items():values[group]=values.get(group,0)+w/len(ns)
  own=dict(v[layer]);updates[v]={g:own.get(g,0)*.6+values.get(g,0)*.4 for g in set(own)|set(values)}
 for v,weights in updates.items():
  ordered=sorted(weights.items(),key=lambda x:-x[1])[:4];total=sum(w for _,w in ordered);v[layer].clear()
  for g,w in ordered:v[layer][g]=w/total
bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(m);bm.free();m.update()
body.parent=rig;mod=body.modifiers.new('Skin','ARMATURE');mod.object=rig
for p in rig.pose.bones:p.rotation_mode='QUATERNION'
(D/'rig-spec.json').write_text(json.dumps(spec,indent=2));(D/'vertex-source-regions.json').write_text(json.dumps({'parts':parts,'original':[list(p) for p in original]}))
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);body.select_set(True);bpy.context.view_layer.objects.active=rig;bpy.ops.export_scene.gltf(filepath=str(D/'repa-v6-sculpt.glb'),export_format='GLB',use_selection=True,export_animations=False);bpy.ops.wm.save_as_mainfile(filepath=str(D/'repa-v6-sculpt.blend'));print('V6 saved',len(m.vertices),sum(len(p.vertices)-2 for p in m.polygons))

"""Native IK/contact-based basic actions; explicit anticipations and contact phases.
No claim of naturalness until evaluated in rendered sequence and actual GLB playback.
"""
import bpy,pathlib,math,json
from mathutils import Vector,Quaternion
B=D;rig=bpy.data.objects['RepaV6Skeleton'];body=bpy.data.objects['RepaV6Body'];m=body.data
bpy.context.view_layer.objects.active=rig;bpy.ops.object.mode_set(mode='EDIT');eb=rig.data.edit_bones
for side in ['L','R']:
 for kind,deform in [('Foot','foot.'+side),('Hand','hand.'+side)]:
  q=eb.new('CTRL'+kind+'.'+side);q.head=eb[deform].head;q.tail=eb[deform].tail;q.parent=eb['root'];q.use_deform=False
 for kind,joint,prox,dist in [('Knee','shin.','leg.','foot.'),('Elbow','forearm.','arm.','hand.')]:
  j=eb[joint+side].head.copy();a=eb[prox+side].head.copy();c=eb[dist+side].head.copy();v=c-a;axis=j-a-v*((j-a).dot(v)/v.length_squared)
  if axis.length<.005:axis=Vector((0,-1,0))
  axis.normalize();q=eb.new('POLE'+kind+'.'+side);q.head=j+axis*.8;q.tail=q.head+Vector((0,0,.1));q.parent=eb['root'];q.use_deform=False
bpy.ops.object.mode_set(mode='OBJECT');P=rig.pose.bones
for p in P:p.rotation_mode='QUATERNION'
for side in ['L','R']:
 for bone,ctrl,pole in [('shin.','CTRLFoot.','POLEKnee.'),('forearm.','CTRLHand.','POLEElbow.')]:
  p=P[bone+side];co=p.constraints.new('IK');co.target=rig;co.subtarget=ctrl+side;co.pole_target=rig;co.pole_subtarget=pole+side;co.chain_count=2;co.use_stretch=False;p.ik_stretch=0;target=p.bone.head_local.copy();best=(1e9,0)
  for k in range(72):
   co.pole_angle=2*math.pi*k/72;bpy.context.view_layer.update();err=(p.head-target).length
   if err<best[0]:best=(err,co.pole_angle)
  co.pole_angle=best[1]
 for bone,ctrl in [('foot.','CTRLFoot.'),('hand.','CTRLHand.')]:
  co=P[bone+side].constraints.new('COPY_ROTATION');co.target=rig;co.subtarget=ctrl+side;co.target_space='WORLD';co.owner_space='WORLD'
rest={p.name:p.bone.head_local.copy() for p in P}
footids={side:[v.index for v in m.vertices if v.co.z<.12 and abs(v.co.x-(1 if side=='R' else -1)*.37)<.3 and any(body.vertex_groups[g.group].name=='foot.'+side and g.weight>.8 for g in v.groups)] for side in ['L','R']}
butt=[v.index for v in m.vertices if .20<v.co.z<.60 and 0<v.co.y<.50 and abs(v.co.x)<.47 and any(body.vertex_groups[g.group].name=='hips' and g.weight>.75 for g in v.groups)]
def sm(a,b,x):t=max(0,min(1,(x-a)/(b-a)));return t*t*(3-2*t)
def lerp(a,b,t):return a+(b-a)*t
def move(name,delta):P[name].location=P[name].bone.matrix_local.to_quaternion().inverted()@Vector(delta)
def rotate(name,axis,angle):
 q0=P[name].bone.matrix_local.to_quaternion();P[name].rotation_quaternion=q0.inverted()@Quaternion(Vector(axis),angle)@q0

def evaluate():
 bpy.context.view_layer.update();ob=body.evaluated_get(bpy.context.evaluated_depsgraph_get());me=ob.to_mesh();pts=[v.co.copy() for v in me.vertices];ob.to_mesh_clear();return pts

def pose(kind,t=0,rooty=0,yaw=0,rootx=0,feet_override=None,foot_yaws=None):
 for p in P:p.location=(0,0,0);p.rotation_quaternion=(1,0,0,0);p.scale=(1,1,1)
 hips=-.045;lift=0;fold=0;seated=0;lean=0;hands={s:Vector(((1 if s=='R' else -1)*.62,-.33,.86)) for s in ['L','R']};feet={s:rest['foot.'+s].copy() for s in ['L','R']};contacts={s:True for s in ['L','R']}
 if kind=='start':
  u=sm(0,1,t);feet['L'].y=-.21*u;feet['R'].y=.21*u;feet['L'].z+=.10*math.sin(math.pi*t);contacts['L']=False;hips-=.013*u
 elif kind=='walk':
  hips-=.025
  for s,off in [('L',0),('R',.5)]:
   phase=(t+off)%1
   if phase<.5:front=.21-.42*phase/.5;rise=0
   else:u=(phase-.5)/.5;front=-.21+.42*sm(0,1,u);rise=.10*math.sin(math.pi*u)**1.25;contacts[s]=False
   feet[s].y-=front;feet[s].z+=rise;sgn=1 if s=='R' else -1;hands[s].y+=sgn*.085*math.sin(2*math.pi*t);hands[s].z+=.01*math.sin(4*math.pi*t)
  hips+=.012*math.cos(4*math.pi*t);rotate('hips',(0,1,0),.018*math.sin(2*math.pi*t));rotate('spine',(0,0,1),-.025*math.sin(2*math.pi*t));rotate('head',(0,1,0),-.012*math.sin(2*math.pi*t))
 elif kind=='stop':
  u=sm(0,1,t);feet['L'].y=-.21*(1-u);feet['L'].z+=.07*math.sin(math.pi*t);feet['R'].y=.21;contacts={'L':False,'R':True};hips-=.013*(1-u)+.008*math.sin(math.pi*t)
 elif kind in ['sitdown','hold','standup']:
  if kind=='sitdown':
   fold=sm(0,.30,t)
   # Two small backward steps, then a short assisted seat climb.
   approach=sm(0,.48,t);rooty=lerp(-1.60,-1.30,approach)
   if t<.48:
    f=t/.48;side='L' if f<.5 else 'R';u=(f*2)%1;feet[side].z+=.065*math.sin(math.pi*u);contacts[side]=False
   seated=sm(.48,.94,t);rooty=lerp(rooty,-.52,sm(.25,1,seated));lift=.08*math.sin(math.pi*seated);hips-=.025*math.sin(math.pi*sm(.25,.55,t));lean=.09*math.sin(math.pi*seated)
  elif kind=='hold':fold=1;seated=1;rooty=-.52
  else:
   departure=sm(.12,.65,t);rooty=lerp(-.52,-1.60,departure);seated=1-sm(.44,.93,t);fold=1-sm(.82,1,t);lean=.13*math.sin(math.pi*sm(.05,.85,t))
  for s in ['L','R']:
   feet[s].y=lerp(feet[s].y,-.20,seated);feet[s].z=lerp(feet[s].z,.48,seated);contacts[s]=seated<.001
   hands[s]=Vector(((1 if s=='R' else -1)*.59,lerp(-.33,-.34,seated),lerp(.86,.75,seated)))
  hips=lerp(hips,.22,seated)
 if feet_override is not None:feet=feet_override;contacts={s:False for s in feet}
 move('root',(rootx,rooty,lift));rotate('root',(0,0,1),yaw);move('hips',(0,0,hips));rotate('spine',(1,0,0),lean)
 for s in ['L','R']:
  move('CTRLFoot.'+s,feet[s]-rest['foot.'+s]);move('CTRLHand.'+s,hands[s]-rest['hand.'+s]+Vector((0,0,hips)))
  if foot_yaws:rotate('CTRLFoot.'+s,(0,0,1),foot_yaws[s]-yaw)
 # The tail is carried out to the right before the body reaches the bench.
 q0=P['tail.01'].bone.matrix_local.to_quaternion();P['tail.01'].rotation_quaternion=q0.inverted()@Quaternion((0,0,1),-.82*fold)@Quaternion((1,0,0),.45*fold)@q0;rotate('tail.02',(0,1,0),-.15*fold);rotate('tail.03',(0,0,1),-.10*fold)
 if seated>.001:
  pts=evaluate();supported=[i for i in butt if -.36<pts[i].y<.28]
  if supported:
   low=min(pts[i].z for i in supported);correction=(.555-low)*seated;hips+=correction;move('hips',(0,0,hips))
   for s in ['L','R']:move('CTRLHand.'+s,hands[s]-rest['hand.'+s]+Vector((0,0,hips)))
 if kind in ['idle','hold']:
  rotate('head',(1,0,0),.006*math.sin(2*math.pi*t));P['spine'].scale.z=1+.0025*math.sin(2*math.pi*t)
 # Sole compensation includes swing height, and runs twice for blended ankle weights.
 desired_heights={s:max(0,feet[s].z-rest['foot.'+s].z) for s in ['L','R']}
 for iteration in range(2):
  pts=evaluate()
  for s in ['L','R']:
   desired=desired_heights[s]
   if seated<.001:
    error=desired-min(pts[i].z for i in footids[s]);feet[s].z+=error;move('CTRLFoot.'+s,feet[s]-rest['foot.'+s])
 bpy.context.view_layer.update();return {'kind':kind,'rooty':rooty,'rootx':rootx,'yaw':yaw,'seated':seated,'contacts':contacts}

# Calibrate functional joint directions in the seated pose, where the rest-chain bend is ambiguous.
pose('hold',0)
for side in ['L','R']:
 sign=1 if side=='R' else -1
 for name,goal in [('shin.'+side,Vector((sign*.36,-.82,P['hips'].head.z-.08))),('forearm.'+side,Vector((sign*.72,-.70,P['arm.'+side].head.z-.22)))]:
  co=next(c for c in P[name].constraints if c.type=='IK');best=(1e9,0)
  for k in range(72):
   co.pole_angle=2*math.pi*k/72;bpy.context.view_layer.update();err=(P[name].head-goal).length
   if err<best[0]:best=(err,co.pole_angle)
  co.pole_angle=best[1]
fps=30;bpy.context.scene.render.fps=fps
for a in list(bpy.data.actions):bpy.data.actions.remove(a)
rig.animation_data_create();clips=[('RepaV6Idle','idle',2),('RepaV6Walk','walk',.6),('RepaV6SitDown','sitdown',1.4),('RepaV6SitHold','hold',2),('RepaV6StandUp','standup',1.2)]
def key(f):
 for p in P:p.keyframe_insert('location',frame=f);p.keyframe_insert('rotation_quaternion',frame=f);p.keyframe_insert('scale',frame=f)
for name,kind,duration in clips:
 rig.animation_data.action=bpy.data.actions.new(name);N=round(duration*fps)
 for f in range(N+1):pose(kind,f/N);key(f)
 rig.animation_data.action.use_fake_user=True
# One continuous sequence. Four alternating pivot steps keep each support foot in world space.
rig.animation_data.action=bpy.data.actions.new('RepaV6ReviewSequence');duration=8.9;N=round(duration*fps);timeline=[]
for f in range(N+1):
 tm=f/fps
 if tm<.5:state=pose('idle',tm/.5,rooty=-1.60,rootx=-2.73,yaw=math.pi/2)
 elif tm<.8:state=pose('start',(tm-.5)/.3,rooty=-1.60,rootx=-2.73+.21*sm(0,1,(tm-.5)/.3),yaw=math.pi/2)
 elif tm<2.6:state=pose('walk',(tm-.8)/.6%1,rooty=-1.60,rootx=-2.52+1.4*(tm-.8),yaw=math.pi/2)
 elif tm<2.9:state=pose('stop',(tm-2.6)/.3,rooty=-1.60,yaw=math.pi/2)
 elif tm<4.1:
  t=min(1,(tm-2.9)/1.0);step=min(1,int(t*2));u=min(1,t*2-step);yaw=math.pi/2-(step+sm(0,1,u))*math.pi/4;feet={};angles={};turn=Quaternion((0,0,1),yaw)
  for side in ['L','R']:
   moving=(side=='R')==(step%2==0);oldstep=step-1 if moving else step;oldangle=math.pi/2-max(0,oldstep)*math.pi/4;newangle=math.pi/2-(step+1)*math.pi/4
   startfoot=rest['foot.'+side].copy()
   if side=='R' and step==0:startfoot.y=.21
   start=Quaternion((0,0,1),oldangle)@startfoot;end=Quaternion((0,0,1),newangle)@rest['foot.'+side]
   if moving:world=start.lerp(end,sm(0,1,u));world.z+=.08*math.sin(math.pi*u);angle=lerp(oldangle,newangle,sm(0,1,u))
   else:world=start;angle=oldangle
   feet[side]=turn.inverted()@world;angles[side]=angle
  if tm>=3.9:
   u=(tm-3.9)/.2;yaw=0;feet={s:rest['foot.'+s].copy() for s in ['L','R']};angles={'L':0,'R':(1-sm(0,1,u))*math.pi/4};feet['R']=(Quaternion((0,0,1),math.pi/4)@rest['foot.R']).lerp(rest['foot.R'],sm(0,1,u));feet['R'].z+=.065*math.sin(math.pi*u)
  state=pose('idle',0,rooty=-1.60,yaw=yaw,feet_override=feet,foot_yaws=angles)
 elif tm<5.5:state=pose('sitdown',(tm-4.1)/1.4)
 elif tm<6.7:state=pose('hold',(tm-5.5)/1.2)
 elif tm<7.9:state=pose('standup',(tm-6.7)/1.2)
 else:state=pose('idle',(tm-7.9),rooty=-1.60)
 timeline.append({'frame':f,'seconds':tm,**state});key(f)
rig.animation_data.action.use_fake_user=True
# Set interpolation linear to honor dense solved contacts and avoid Bezier overshoot.
for action in bpy.data.actions:
 for layer in action.layers:
  for strip in layer.strips:
   for slot in action.slots:
    bag=strip.channelbag(slot)
    if bag:
     for fc in bag.fcurves:
      for k in fc.keyframe_points:k.interpolation='LINEAR'
bpy.context.scene.frame_set(0)
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);body.select_set(True);bpy.context.view_layer.objects.active=rig
kwargs=dict(filepath=str(B/'repa-v6-motion.glb'),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='ACTIONS',export_anim_single_armature=True,export_force_sampling=True,export_frame_range=False,export_def_bones=True)
bpy.ops.export_scene.gltf(**kwargs);bpy.ops.wm.save_as_mainfile(filepath=str(B/'repa-v6-motion.blend'));(B/'timeline.json').write_text(json.dumps(timeline,indent=2));(B/'motion-spec.json').write_text(json.dumps({'fps':fps,'duration':duration,'walk_speed':1.4,'walk_cycle':.6,'clips':clips,'deform_bones':20,'status':'visual QA pending'},indent=2));print('V6 motion saved')

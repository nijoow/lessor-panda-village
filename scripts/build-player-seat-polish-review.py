"""Local v7j -> v8f seat/tail polish. Never changes production assets.
Blender -b --python scripts/build-player-seat-polish-review.py -- --input /path/repa-v6-sculpt.blend --output /path/new-v8f
Then: python3 scripts/pack-review-glb.py /path/new-v8f/repa-v6-motion.glb /path/new-v8f/repa-v8f-review.glb
"""
import argparse,sys,hashlib
from pathlib import Path
ap=argparse.ArgumentParser();ap.add_argument('--input',required=True);ap.add_argument('--output',required=True);args=ap.parse_args(sys.argv[sys.argv.index('--')+1:]);SOURCE=Path(args.input);D=Path(args.output);D.mkdir(parents=True,exist_ok=True)
assert hashlib.sha256(SOURCE.read_bytes()).hexdigest()=='b905e043f25a5598ac309c07e9817b38147bc24fe8e5ef03b031a4168e6f16ae','Expected preserved v7j rest sculpture'

import bpy,bmesh,numpy as np,math,json
from pathlib import Path
from mathutils import Vector
bpy.ops.wm.open_mainfile(filepath=str(SOURCE));body=bpy.data.objects['RepaV6Body'];m=body.data;rig=bpy.data.objects['RepaV6Skeleton']
def sm(a,b,x):t=max(0,min(1,(x-a)/(b-a)));return t*t*(3-2*t)
b=rig.data.bones['tail.04'];axis=(b.tail_local-b.head_local).normalized();cap=0
for v in m.vertices:
 tw=sum(g.weight for g in v.groups if body.vertex_groups[g.group].name=='tail.04')
 if tw>.5:
  d=v.co-b.tail_local;a=d.dot(axis);r=(d-axis*a).length;amount=.075*sm(-.12,0,a)*max(0,1-(r/.26)**2);v.co+=axis*amount;cap+=amount>0
# Small volume-preserving smoothing only on knee/posterior surface; face/hands remain byte-identical in position.
coords=[v.co.copy() for v in m.vertices];ns=[[] for v in m.vertices]
for e in m.edges:
 a,b=e.vertices;ns[a].append(b);ns[b].append(a)
mask=[]
for v in m.vertices:
 p=v.co;tail=sum(g.weight for g in v.groups if body.vertex_groups[g.group].name.startswith('tail.'))
 mask.append(sm(.18,.29,p.z)*(1-sm(.70,.88,p.z))*sm(.15,.30,abs(p.x))*(1-sm(.55,.72,p.y))*(1-min(1,tail*2))*(1-sm(.60,.78,abs(p.x))))
for _ in range(6):
 for rate in [.5,-.53]:
  updates={i:coords[i]+(sum((coords[j] for j in ns[i]),Vector())/len(ns[i])-coords[i])*(rate*w) for i,w in enumerate(mask) if w>.001 and ns[i]}
  for i,p in updates.items():coords[i]=p
for v,p in zip(m.vertices,coords):v.co=p
m.update();m.calc_loop_triangles();uv=m.uv_layers.active.data;W=H=2048;texmask=np.zeros((H,W),np.float32)
for tri in m.loop_triangles:
 weights=np.array([mask[i] for i in tri.vertices],np.float32)
 if max(weights)<.01:continue
 co=np.array([uv[i].uv[:] for i in tri.loops])*[W,H]-.5;lo=np.maximum(np.floor(co.min(0)).astype(int),0);hi=np.minimum(np.ceil(co.max(0)).astype(int),[W-1,H-1])
 if np.any(hi<lo):continue
 X,Y=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1));v0=co[1]-co[0];v1=co[2]-co[0];det=v0[0]*v1[1]-v1[0]*v0[1]
 if abs(det)<1e-8:continue
 dx=X-co[0,0];dy=Y-co[0,1];a=(dx*v1[1]-v1[0]*dy)/det;c=(v0[0]*dy-dx*v0[1])/det;d=1-a-c;inside=(a>=-1e-5)&(c>=-1e-5)&(d>=-1e-5);value=d*weights[0]+a*weights[1]+c*weights[2];sl=np.s_[lo[1]:hi[1]+1,lo[0]:hi[0]+1];texmask[sl]=np.maximum(texmask[sl],np.where(inside,value,0))
mat=m.materials[0];bs=mat.node_tree.nodes['Principled BSDF'];color_node=bs.inputs['Base Color'].links[0].from_node;normal_node=next(n for n in mat.node_tree.nodes if n.type=='NORMAL_MAP').inputs['Color'].links[0].from_node
for node,name,isnormal in [(color_node,'v8-local-color',False),(normal_node,'v8-local-normal',True)]:
 old=node.image;arr=np.empty(W*H*4,np.float32);old.pixels.foreach_get(arr);arr=arr.reshape(H,W,4)
 if isnormal:
  w=(texmask*.80)[:,:,None];arr[:,:,:3]=arr[:,:,:3]*(1-w)+np.array([.5,.5,1],np.float32)*w
 else:
  blur=arr[:,:,:3].copy()
  for _ in range(3):
   for ax in [0,1]:blur=(np.roll(blur,2,ax)+4*np.roll(blur,1,ax)+6*blur+4*np.roll(blur,-1,ax)+np.roll(blur,-2,ax))/16
  orange=(blur[:,:,0]>blur[:,:,1]*1.3)&(blur[:,:,1]>blur[:,:,2]*1.1);w=(texmask*orange*.90)[:,:,None];arr[:,:,:3]=arr[:,:,:3]*(1-w)+blur*w
 im=bpy.data.images.new(name,W,H,alpha=True);im.colorspace_settings.name=old.colorspace_settings.name;im.pixels.foreach_set(arr.ravel());im.filepath_raw=str(D/(name+'.png'));im.file_format='PNG';im.save();im.pack();node.image=im
bm=bmesh.new();bm.from_mesh(m);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(m);bm.free();bpy.ops.wm.save_as_mainfile(filepath=str(D/'repa-v6-sculpt.blend'));(D/'local-changes.json').write_text(json.dumps({'baseline':'v7j','tail_cap_vertices':int(cap),'knee_surface_vertices':sum(w>.001 for w in mask),'masked_texels':int((texmask>.01).sum()),'face_hand_geometry':'preserved'},indent=2))

"""Native IK/contact-based basic actions; explicit anticipations and contact phases.
No claim of naturalness until evaluated in rendered sequence and actual GLB playback.
"""
import bpy,pathlib,math,json
from mathutils import Vector,Quaternion
B=D;bpy.ops.wm.open_mainfile(filepath=str(D/'repa-v6-sculpt.blend'));rig=bpy.data.objects['RepaV6Skeleton'];body=bpy.data.objects['RepaV6Body'];m=body.data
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
 for bone,ctrl in [('foot.','CTRLFoot.')]:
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

def pose_base(kind,t=0,rooty=0,yaw=0,rootx=0,feet_override=None,foot_yaws=None):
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
 move('root',(rootx,rooty,lift));rotate('root',(0,0,1),yaw);move('hips',(-.035*math.sin(2*math.pi*t) if kind=='walk' else 0,0,hips));rotate('spine',(1,0,0),lean)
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


SEAT_HIP=.73
SEAT_LIFT=.148

def pose(kind,t=0,rooty=0,yaw=0,rootx=0,feet_override=None,foot_yaws=None):
 if kind not in ['sitdown','hold','standup']:
  return pose_base(kind,t,rooty,yaw,rootx,feet_override,foot_yaws)
 for p in P:p.location=(0,0,0);p.rotation_quaternion=(1,0,0,0);p.scale=(1,1,1)
 hz=.535;pitch=0;lean=0;fold=1;seated=0;toe=0;phase='';contacts={s:True for s in ['L','R']};footy={s:-1.40 for s in contacts};footz={s:.14 for s in contacts}
 def step_pair(a,b,u):
  # Alternating feet, support stays at its actual world position.
  root=lerp(a,b,sm(0,1,u));part=min(1,int(u*2));v=min(1,u*2-part)
  for side in contacts:
   moving=(side=='L')==(part==0)
   footy[side]=lerp(a,b,sm(0,1,v)) if moving else a if part==0 else b
   footz[side]=.14+.065*math.sin(math.pi*v) if moving else .14;contacts[side]=not moving
  return root
 if kind=='sitdown':
  sec=t*2.0;fold=sm(0,.32,sec)
  if sec<.45:
   phase='backward positioning';rooty=step_pair(-1.60,-1.40,sec/.45)
  elif sec<.80:
   phase='crouch on both feet';u=sm(.45,.80,sec);rooty=-1.40;hz=lerp(.535,.395,u);pitch=.32*u;lean=.25*u
  elif sec<.95:
   phase='toe-supported push';u=sm(.80,.95,sec);rooty=-1.40;hz=lerp(.395,.60,u);pitch=lerp(.32,.24,u);lean=lerp(.25,.16,u);toe=.28*u
  elif sec<1.45:
   phase='ballistic tuck';u=(sec-.95)/.50;rooty=lerp(-1.40,-.23,u);hz=lerp(.60,SEAT_HIP,u)+1.10*u*(1-u);pitch=lerp(.24,.65,sm(0,.85,u));lean=lerp(.16,.06,u);seated=sm(0,1,u);contacts={s:False for s in contacts};toe=.28*(1-sm(0,.30,u))
   for side in contacts:
    footy[side]=lerp(-1.40,-.45,sm(0,1,u));footz[side]=lerp(.19,.43,u)+.30*math.sin(math.pi*u)
  else:
   phase='seat contact and settle';u=sm(1.45,1.78,sec);rooty=-.23;hz=SEAT_HIP+.025*math.sin(math.pi*u);pitch=.65;lean=.06-.03*math.sin(math.pi*u);seated=1;contacts={s:False for s in contacts};footy={s:-.45 for s in contacts};footz={s:.43 for s in contacts}
 elif kind=='hold':
  phase='seated support';rooty=-.23;hz=SEAT_HIP;pitch=.65;lean=.06;seated=1;contacts={s:False for s in contacts};footy={s:-.45 for s in contacts};footz={s:.43 for s in contacts}
 else:
  sec=t*2.0;fold=1-sm(1.45,1.90,sec)
  if sec<.25:
   phase='supported forward lean';u=sm(0,.25,sec);rooty=lerp(-.23,-.70,u);hz=SEAT_HIP;pitch=lerp(.65,.48,u);lean=lerp(.06,.32,u);seated=1-u*.20;contacts={s:False for s in contacts}
   footy={s:lerp(-.45,-1.13,u) for s in contacts};footz={s:.43 for s in contacts}
  elif sec<.65:
   phase='clear seat then drop';u=(sec-.25)/.40;rooty=lerp(-.70,-1.12,u);hz=lerp(SEAT_HIP,.435,u*u);pitch=lerp(.48,.35,u);lean=.32;seated=.8*(1-u);contacts={s:False for s in contacts};footy={s:lerp(-1.13,-1.28,sm(0,1,u)) for s in contacts};footz={s:lerp(.43,.14,sm(0,.94,u)) for s in contacts}
  elif sec<.86:
   phase='landing absorption';u=sm(.65,.86,sec);rooty=lerp(-1.12,-1.20,u);hz=.435-.055*math.sin(math.pi*u);pitch=lerp(.35,.30,u);lean=lerp(.32,.24,u);footy={s:-1.28 for s in contacts}
  elif sec<1.30:
   phase='extend from planted feet';u=sm(.86,1.30,sec);rooty=lerp(-1.20,-1.28,u);hz=lerp(.435,.535,u);pitch=.30*(1-u);lean=.24*(1-u);footy={s:-1.28 for s in contacts}
  else:
   phase='step clear of bench';rooty=step_pair(-1.28,-1.60,sm(1.30,2.0,sec))
 rootlift=SEAT_LIFT*(sm(.95,1.45,t*2) if kind=='sitdown' else 1 if kind=='hold' else 1-sm(.25,.65,t*2))
 # Small overlap in chest, head and arms; deterministic phase curves, not an idle sine loop.
 action_sec=t*2 if kind!='hold' else 2
 if kind=='sitdown':
  lean+=-.045*math.sin(math.pi*max(0,min(1,(action_sec-.95)/.5)))+.045*math.sin(math.pi*sm(1.45,1.82,action_sec))
 head_nod=0
 if kind=='sitdown':head_nod=.045*sm(.55,.85,action_sec)-.075*sm(.95,1.20,action_sec)+.030*sm(1.35,1.75,action_sec)+.025*math.sin(math.pi*sm(1.50,1.87,action_sec))
 move('root',(0,rooty,rootlift));move('hips',(0,0,hz-.58));rotate('hips',(1,0,0),pitch);rotate('spine',(1,0,0),-pitch+lean);rotate('head',(1,0,0),head_nod)
 for side in contacts:
  foot=Vector(((1 if side=='R' else -1)*.37,footy[side]-rooty,footz[side]));move('CTRLFoot.'+side,foot-rest['foot.'+side]);rotate('CTRLFoot.'+side,(1,0,0),toe)
  # Hands counterbalance the trunk; no fabricated contact with an unreachable seat.
  upper_offset_y=-.39*math.sin(pitch);upper_offset_z=.39*(math.cos(pitch)-1)+(hz-.58)
  sec=action_sec-(.035 if side=='L' else 0);back=sm(.45,.80,sec)*(1-sm(.82,.98,sec)) if kind=='sitdown' else 0;swing=sm(.84,1.08,sec)*(1-sm(1.28,1.65,sec)) if kind=='sitdown' else 0
  hand=Vector(((1 if side=='R' else -1)*lerp(.62,.45,seated),-.33+upper_offset_y-.08*seated+.07*back-.14*swing,.86+upper_offset_z+.08*seated-.035*back+.12*swing));move('CTRLHand.'+side,hand-rest['hand.'+side])
 q0=P['tail.01'].bone.matrix_local.to_quaternion();P['tail.01'].rotation_quaternion=q0.inverted()@Quaternion((1,0,0),-pitch)@Quaternion((0,0,1),-1.15*fold)@Quaternion((0,1,0),.25*fold)@Quaternion((1,0,0),0)@q0;rotate('tail.02',(0,1,0),.10*fold);rotate('tail.03',(0,1,0),-.25*fold);rotate('tail.04',(0,1,0),-.20*fold)
 P['tail.01'].location=q0.inverted()@Quaternion((1,0,0),-pitch)@Vector((0,-.07*seated,-.28*seated))
 # Ground constraints apply only when the phase has ground support. Flight is explicit.
 for iteration in range(3):
  pts=evaluate()
  for side in contacts:
   if contacts[side]:
    error=-min(pts[i].z for i in footids[side]);footz[side]+=error;foot=Vector(((1 if side=='R' else -1)*.37,footy[side]-rooty,footz[side]));move('CTRLFoot.'+side,foot-rest['foot.'+side])
 bpy.context.view_layer.update();return {'kind':kind,'rooty':rooty,'rootx':0,'yaw':0,'seated':seated,'contacts':contacts,'phase':phase,'hips_z':hz,'pelvis_pitch':pitch}

# Calibrate functional joint directions in the seated pose, where the rest-chain bend is ambiguous.
pose('hold',0)
for side in ['L','R']:
 sign=1 if side=='R' else -1
 for name,goal in [('shin.'+side,Vector((sign*.36,-.60,.83))),('forearm.'+side,Vector((sign*.72,-1.1,P['arm.'+side].head.z-.20)))]:
  co=next(c for c in P[name].constraints if c.type=='IK');best=(1e9,0)
  for k in range(72):
   co.pole_angle=2*math.pi*k/72;bpy.context.view_layer.update();err=(P[name].head-goal).length
   if err<best[0]:best=(err,co.pole_angle)
  co.pole_angle=best[1]
print('SEAT_HIP',SEAT_HIP)
def bake_actions():
 global fps,clips,duration,timeline
 fps=30;bpy.context.scene.render.fps=fps
 for a in list(bpy.data.actions):bpy.data.actions.remove(a)
 rig.animation_data_create();clips=[('RepaV6Idle','idle',2),('RepaV6Walk','walk',.6),('RepaV6SitDown','sitdown',2.0),('RepaV6SitHold','hold',2),('RepaV6StandUp','standup',2.0)]
 def key(f):
  for p in P:p.keyframe_insert('location',frame=f);p.keyframe_insert('rotation_quaternion',frame=f);p.keyframe_insert('scale',frame=f)
 for name,kind,duration in clips:
  rig.animation_data.action=bpy.data.actions.new(name);N=round(duration*fps)
  for f in range(N+1):pose(kind,f/N);key(f)
  rig.animation_data.action.use_fake_user=True
 # One continuous sequence. Four alternating pivot steps keep each support foot in world space.
 rig.animation_data.action=bpy.data.actions.new('RepaV6ReviewSequence');duration=10.3;N=round(duration*fps);timeline=[]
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
   lead=math.sin(math.pi*min(1,(tm-2.9)/1.2));rotate('spine',(0,0,1),-.10*lead);rotate('head',(0,0,1),-.18*lead)
  elif tm<6.1:state=pose('sitdown',(tm-4.1)/2.0)
  elif tm<7.3:state=pose('hold',(tm-6.1)/1.2)
  elif tm<9.3:state=pose('standup',(tm-7.3)/2.0)
  else:state=pose('idle',(tm-9.3),rooty=-1.60)
  timeline.append({'frame':f,'seconds':tm,**state});key(f)
 rig.animation_data.action.use_fake_user=True
bake_actions()
# Set interpolation linear to honor dense solved contacts and avoid Bezier overshoot.
for action in bpy.data.actions:
 for layer in action.layers:
  for strip in layer.strips:
   for slot in action.slots:
    bag=strip.channelbag(slot)
    if bag:
     for fc in bag.fcurves:
      for k in fc.keyframe_points:k.interpolation='LINEAR'
# Bake local corrective smoothing back into rest-space morphs. Runtime stays standard glTF LBS.
from mathutils import Matrix
last_action=rig.animation_data.action;rig.animation_data.action=None
body.shape_key_add(name='Basis')
mod=next(x for x in body.modifiers if x.type=='ARMATURE');mod.use_deform_preserve_volume=False
corrective_stats={}
for keyname,kind,t in [('KneeSeatRelief','hold',0),('KneeCrouchRelief','sitdown',.39)]:
 for k in body.data.shape_keys.key_blocks:k.value=0
 pose(kind,t);source=evaluate();mask=[]
 for v in m.vertices:
  q=v.co;leg=sum(g.weight for g in v.groups if body.vertex_groups[g.group].name.startswith(('leg.','shin.')))
  mask.append(sm(.15,.28,q.z)*(1-sm(.68,.88,q.z))*sm(.12,.30,abs(q.x))*(1-sm(.70,.94,q.y))*(1-sm(.60,.78,abs(q.x)))*(1-min(1,sum(g.weight for g in v.groups if body.vertex_groups[g.group].name.startswith("tail."))*2)))
 for v in m.vertices:
  q=v.co;fw=sum(g.weight for g in v.groups if body.vertex_groups[g.group].name.startswith('foot.'))
  mask[v.index]=max(mask[v.index],sm(.06,.12,q.z)*(1-sm(.25,.32,q.z))*sm(.0,.15,q.y)*sm(.15,.30,abs(q.x))*fw)
 if keyname=='KneeSeatRelief':
  for v in m.vertices:
   q=v.co;w=sm(.20,.40,q.y)*(1-sm(.75,.95,q.y))*sm(.40,.60,q.z)*(1-sm(.90,1.15,q.z))*(1-sm(.35,.65,abs(q.x)))
   mask[v.index]=max(mask[v.index],w*.65)
 neighbors=[[] for v in m.vertices]
 for e in m.edges:
  a,b=e.vertices;neighbors[a].append(b);neighbors[b].append(a)
 target=[p.copy() for p in source]
 for iteration in range(60):
  nextpos=[p.copy() for p in target]
  for i,w in enumerate(mask):
   if w>.001 and neighbors[i]:nextpos[i]=target[i].lerp(sum((target[j] for j in neighbors[i]),Vector())/len(neighbors[i]),.65*w)
  target=nextpos
 # A seated pelvis compresses its underside against the actual seat plane.
 if keyname=='KneeSeatRelief':
  for i,p in enumerate(target):
   if abs(p.x)<1.10 and -.40<p.y<.40 and p.z<.546:
    p.z=.546
 matrices={p.name:p.matrix@p.bone.matrix_local.inverted() for p in P}
 key=body.shape_key_add(name=keyname);count=0;maxdelta=0
 for v in m.vertices:
  i=v.index;delta=target[i]-source[i]
  if delta.length<1e-6:continue
  mat=Matrix(((0,0,0,0),)*4)
  for g in v.groups:mat+=matrices[body.vertex_groups[g.group].name]*g.weight
  delta=mat.to_3x3().inverted_safe()@delta
  if delta.length>.50:delta*=.50/delta.length
  key.data[i].co=v.co+delta;count+=1;maxdelta=max(maxdelta,delta.length)
 corrective_stats[keyname]={'vertices':count,'maximum_rest_delta':maxdelta};key.value=0
for key in body.data.shape_keys.key_blocks:key.value=0
bake_actions()
for action in bpy.data.actions:
 for layer in action.layers:
  for strip in layer.strips:
   for slot in action.slots:
    bag=strip.channelbag(slot)
    if bag:
     for fc in bag.fcurves:
      for key in fc.keyframe_points:key.interpolation='LINEAR'
(B/'corrective-morphs.json').write_text(json.dumps(corrective_stats,indent=2))

bpy.context.scene.frame_set(0)
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);body.select_set(True);bpy.context.view_layer.objects.active=rig
kwargs=dict(filepath=str(B/'repa-v6-motion.glb'),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='ACTIONS',export_anim_single_armature=True,export_force_sampling=True,export_frame_range=False,export_def_bones=True)
bpy.ops.export_scene.gltf(**kwargs);bpy.ops.wm.save_as_mainfile(filepath=str(B/'repa-v6-motion.blend'));(B/'timeline.json').write_text(json.dumps(timeline,indent=2));(B/'motion-spec.json').write_text(json.dumps({'fps':fps,'duration':duration,'walk_speed':1.4,'walk_cycle':.6,'clips':clips,'deform_bones':20,'status':'visual QA pending'},indent=2));print('V6 motion saved')

from pathlib import Path
import json,struct,sys,math
p=D/'repa-v6-motion.glb';raw=p.read_bytes();n=struct.unpack_from('<I',raw,12)[0];doc=json.loads(raw[20:20+n]);blob=bytearray(raw[28+n:]);node=next(i for i,x in enumerate(doc['nodes']) if 'mesh' in x and 'skin' in x);mesh=doc['meshes'][doc['nodes'][node]['mesh']];names=mesh['extras']['targetNames'];assert set(names)=={'KneeSeatRelief','KneeCrouchRelief'}
def sm(a,b,x):t=max(0,min(1,(x-a)/(b-a)));return t*t*(3-2*t)
def weights(kind,t):
 if kind=='hold':return [1,0]
 if kind=='sit':return [sm(.95,1.45,t),sm(.45,.80,t)*(1-sm(.80,1.10,t))]
 if kind=='stand':return [1-sm(.25,.65,t),sm(.45,.70,t)*(1-sm(.86,1.30,t))]
 return [0,0]
def acc(values,typ,count):
 blob.extend(b'\0'*(-len(blob)%4));off=len(blob);blob.extend(struct.pack('<'+'f'*len(values),*values));vi=len(doc['bufferViews']);doc['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':len(values)*4});ai=len(doc['accessors']);d={'bufferView':vi,'componentType':5126,'count':count,'type':typ};
 if typ=='SCALAR':d.update(min=[min(values)],max=[max(values)])
 doc['accessors'].append(d);return ai
for a in doc['animations']:
 name=a['name'];duration={'RepaV6Idle':2,'RepaV6Walk':.6,'RepaV6SitDown':2,'RepaV6SitHold':2,'RepaV6StandUp':2,'RepaV6ReviewSequence':10.3}[name];N=round(duration*30);values=[];times=[i/30 for i in range(N+1)]
 for t in times:
  kind='idle';local=t
  if name=='RepaV6SitDown':kind='sit'
  elif name=='RepaV6SitHold':kind='hold'
  elif name=='RepaV6StandUp':kind='stand'
  elif name=='RepaV6ReviewSequence':
   if 4.1<=t<6.1:kind='sit';local=t-4.1
   elif 6.1<=t<7.3:kind='hold'
   elif 7.3<=t<9.3:kind='stand';local=t-7.3
  w=weights(kind,local);lookup={'KneeSeatRelief':w[0],'KneeCrouchRelief':w[1]};values.extend(lookup[n] for n in names)
 ia=acc(times,'SCALAR',len(times));oa=acc(values,'SCALAR',len(values));si=len(a['samplers']);a['samplers'].append({'input':ia,'output':oa,'interpolation':'LINEAR'});a['channels'].append({'sampler':si,'target':{'node':node,'path':'weights'}})
blob.extend(b'\0'*(-len(blob)%4));doc['buffers'][0]['byteLength']=len(blob);js=json.dumps(doc,separators=(',',':')).encode();js+=b' '*(-len(js)%4);p.write_bytes(struct.pack('<III',0x46546c67,2,28+len(js)+len(blob))+struct.pack('<II',len(js),0x4e4f534a)+js+struct.pack('<II',len(blob),0x004e4942)+blob);print('Patched two corrective morph tracks into six existing clips',p,len(blob))

import bpy,sys
from pathlib import Path
B=D;bpy.ops.wm.open_mainfile(filepath=str(B/'repa-v6-motion.blend'));rig=bpy.data.objects['RepaV6Skeleton'];keys=bpy.data.objects['RepaV6Body'].data.shape_keys;keys.animation_data_create()
def sm(a,b,x):t=max(0,min(1,(x-a)/(b-a)));return t*t*(3-2*t)
def values(name,t):
 kind='idle';local=t
 if name=='RepaV6SitDown':kind='sit'
 elif name=='RepaV6SitHold':kind='hold'
 elif name=='RepaV6StandUp':kind='stand'
 elif name=='RepaV6ReviewSequence':
  if 4.1<=t<6.1:kind='sit';local=t-4.1
  elif 6.1<=t<7.3:kind='hold'
  elif 7.3<=t<9.3:kind='stand';local=t-7.3
 if kind=='hold':return [1,0]
 if kind=='sit':return [sm(.95,1.45,local),sm(.45,.80,local)*(1-sm(.80,1.10,local))]
 if kind=='stand':return [1-sm(.25,.65,local),sm(.45,.70,local)*(1-sm(.86,1.30,local))]
 return [0,0]
for action in list(bpy.data.actions):
 lo,hi=action.frame_range;keys.animation_data.action=action;slot=action.slots.new(id_type='KEY',name='KneeCorrectives');keys.animation_data.action_slot=slot
 for frame in range(round(lo),round(hi)+1):
  for name,value in zip(['KneeSeatRelief','KneeCrouchRelief'],values(action.name,frame/30)):
   k=keys.key_blocks[name];k.value=value;k.keyframe_insert('value',frame=frame)
 for layer in action.layers:
  for strip in layer.strips:
   bag=strip.channelbag(slot)
   if bag:
    for fc in bag.fcurves:
     for point in fc.keyframe_points:point.interpolation='LINEAR'
a=bpy.data.actions['RepaV6ReviewSequence'];rig.animation_data.action=a;rig.animation_data.action_slot=next(s for s in a.slots if s.target_id_type=='OBJECT');keys.animation_data.action=a;keys.animation_data.action_slot=next(s for s in a.slots if s.target_id_type=='KEY');bpy.context.scene.frame_start=0;bpy.context.scene.frame_end=309;bpy.context.scene.frame_set(195);bpy.ops.wm.save_as_mainfile(filepath=str(B/'repa-v8f-authoring.blend'));print('Saved source with synchronized rig and corrective shape slots')

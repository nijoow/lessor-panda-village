"""Original baked character animation. The two-link hind-leg solution keeps
the supporting paw level and follows the village's 2.8 / 5.2 unit speeds."""
import bpy,math
from mathutils import Vector as V,Quaternion as Q
PI=math.pi;TAU=math.tau
def sm(t):t=max(0,min(1,t));return t*t*(3-2*t)
def turn(a,d):return Q(V(a),math.radians(d))
def rot(x=0,y=0,z=0):return turn((0,0,1),z)@turn((0,1,0),y)@turn((1,0,0),x)
def animate(rig,bones,who):
 rem=who=='Remi';scene=bpy.context.scene;rig.animation_data_create();pose=rig.pose.bones
 plan={'Idle':340,'Walk':50,'Run':40,'SitDown':82,'Sit':300,'StandUp':72,'Jump':78,'Wave':184,'Dance':176}
 for kind,end in plan.items():
  a=bpy.data.actions.new(who+kind);a.use_fake_user=True;rig.animation_data.action=a
  last={};gait=kind in ('Walk','Run');run=kind=='Run'
  for f in sorted(set([*range(0,end+1,1 if gait else 4),end])):
   t=f/end;sn=math.sin(TAU*t);co=math.cos(TAU*t);flutter=math.sin(2*TAU*t);breath=sn
   seat=1 if kind=='Sit' else sm(t) if kind=='SitDown' else 1-sm(t) if kind=='StandUp' else 0
   jump=math.sin(PI*t)**1.4 if kind=='Jump' else 0;dance=1 if kind=='Dance' else 0
   wave=sm(t/.20)*sm((1-t)/.20) if kind=='Wave' else 0
   world={};shift=V((0,0,0));targets={}
   if gait:
    duty=.28 if run else .5;speed=5.2 if run else 2.8;period=end/100
    shift.x=(.021 if run else .026)*math.sin(TAU*(t-.09))
    shift.z=(-.036 if run else -.03)+(.035 if run else .023)*(-math.cos(2*TAU*(t-duty/2)))
    for side,ph in [('R',t%1),('L',(t+.5)%1)]:
     ankle=bones['foot.'+side][0];travel=speed*period*duty
     if ph<=duty:
      dy=speed*period*ph-travel/2;lift=0;pitch=0
     else:
      u=(ph-duty)/(1-duty);slope=speed*period*(1-duty)
      # Cubic Hermite: equal positive velocity on leaving and touching ground.
      dy=(1-2*sm(u))*travel/2+(2*u**3-3*u*u+u)*slope
      lift=(.245 if run else .134)*math.sin(PI*u)**1.35
      pitch=(16 if run else 9)*math.sin(TAU*u)*math.sin(PI*u)
     targets[side]=(ankle+V((0,dy,lift)),pitch)
   else:
    shift.y=-.066*seat;shift.z=.205*seat-.084*jump+.024*dance*(1-co);shift.x=.032*dance*sn
   hr=rot(-1.5*jump+4*seat,(-2.5*sn if gait else -4*dance*sn),(4.4*co if gait else 4*dance*sn))
   if gait:
    # Clamp the hip height to the reach of both legs, without translating either planted paw.
    for side,(p,pitch) in targets.items():
     top=bones['thigh.'+side][0];h=bones['pelvis'][0]+hr@(top-bones['pelvis'][0])+V((shift.x,shift.y,0))
     l=(bones['thigh.'+side][1]-top).length+(bones['shin.'+side][1]-bones['shin.'+side][0]).length-.002
     horiz=(p.x-h.x)**2+(p.y-h.y)**2
     shift.z=min(shift.z,p.z+math.sqrt(max(.001,l*l-horiz))-h.z)
   def absolute(n,desired):
    pb=pose[n];b=pb.bone.matrix_local.to_quaternion();pt=bones[n][2];parent=world.get(pt,Q((1,0,0,0)));qr=b.inverted()@parent.inverted()@desired@b;qr.normalize()
    if n in last:qr.make_compatible(last[n])
    last[n]=qr.copy();pb.rotation_mode='QUATERNION';pb.rotation_quaternion=qr;world[n]=desired;pb.keyframe_insert(data_path='rotation_quaternion',frame=f,group=n)
   absolute('root',rot());absolute('pelvis',hr)
   pose['pelvis'].location=pose['pelvis'].bone.matrix_local.to_quaternion().inverted()@shift;pose['pelvis'].keyframe_insert(data_path='location',frame=f,group='pelvis')
   spine=rot(((-6.6 if run else -2.7) if gait else (-1*breath if kind=='Idle' else 0)) +3.0*seat-8*jump,(-1.4*sn if gait else 3*dance*sn),(-4.8*co if gait else -8*dance*sn))
   absolute('spine',spine)
   head=rot(((-2 if run else -.7)+1.5*flutter if gait else 1.3*breath)-4*jump+2*seat,(-1.6*sn if gait else 2.3*sn)+(-4.2 if rem else -3)*wave,(-1.6*co if gait else (2 if rem else 1.4)*sn)+(-6 if rem else -4)*wave)
   absolute('head',head)
   for side,s in [('L',-1),('R',1)]:
    top=bones['thigh.'+side][0];k0=bones['shin.'+side][0];a0=bones['foot.'+side][0]
    h=bones['pelvis'][0]+shift+hr@(top-bones['pelvis'][0])
    if gait:p,pitch=targets[side]
    else:p=a0+shift+V((0,-.327*seat,.194*seat+.16*jump));pitch=-12*seat+9*jump
    L=(k0-top).length;M=(a0-k0).length;D=p-h;dist=max(abs(L-M)+.002,min(D.length,L+M-.00015));direction=D.normalized()
    along=(L*L-M*M+dist*dist)/(2*dist);bend=math.sqrt(max(0,L*L-along*along));pole=V((s*.038,-1,.005));pole=(pole-direction*direction.dot(pole)).normalized()
    knee=h+direction*along+pole*bend
    absolute('thigh.'+side,(k0-top).rotation_difference(knee-h))
    absolute('shin.'+side,(a0-k0).rotation_difference(p-knee));footRot=rot(pitch,0,0);absolute('foot.'+side,footRot)
    # A deformation bone follows the articulated leg but keeps this thick coat
    # section level instead of pulling the hock through the rear of the belly.
    name='haunch.'+side;rest=bones[name][0];root=bones['pelvis'][0]
    parentHead=root+shift+hr@(rest-root)
    lowerDelta=p-a0;control=rest+.54*lowerDelta+.46*shift
    control.y+=.075*((knee-k0).y-(.55*lowerDelta+.45*shift).y)
    pb=pose[name];pb.location=pb.bone.matrix_local.to_quaternion().inverted()@hr.inverted()@(control-parentHead)
    pb.keyframe_insert(data_path='location',frame=f,group=name);absolute(name,hr.slerp(footRot,.54))
    armwave=wave if side=='R' else 0
    if gait:sw=max(-35,min(35,-s*(50 if run else 34)*(targets['R'][0].y-targets['L'][0].y)));el=-4.5-max(0,-sw)*(.24 if run else .14)
    else:sw=-30*seat+(-14*jump)+(s*15*sn*dance);el=-13*seat-7*jump-7*dance
    sw+=(-8*armwave);spread=-(6.5 if run else 4.3) if gait else -3*jump-12*dance-8*s*sn*dance
    # The clavicle contributes a fraction first; shoulder socket weights blend
    # into the upper arm across multiple rings rather than a single hinge.
    cd=rot(sw*.12,s*(spread*.21-19*armwave),0);absolute('clavicle.'+side,spine@cd)
    # Shoulder glides around a barrel chest at full swing, while the sewn
    # socket perimeter remains on the spine. Zero translation at rest.
    clav=pose['clavicle.'+side];outward=.069*sm(abs(sw)/23) if gait else 0
    clav.location=clav.bone.matrix_local.to_quaternion().inverted()@V((s*outward,0,0))
    clav.keyframe_insert(data_path='location',frame=f,group=clav.name)
    arm=spine@rot(sw,s*(spread-(53 if rem else 57)*armwave),s*4.2*armwave)
    fore=arm@rot(el-11*armwave,s*(-10+9*math.sin(TAU*t*3))*armwave)
    wrist=fore@rot(-2*armwave,s*9*math.sin(3*TAU*t)*armwave,-s*19*armwave)
    direction=lambda n:(bones[n+'.'+side][1]-bones[n+'.'+side][0]).normalized()
    hd=direction('paw');axis=wrist@hd;top=V((s*(-hd.z),0,abs(hd.x))).normalized()
    normal=wrist@(top*math.cos(TAU*.389)+V((0,1,0))*math.sin(TAU*.389));normal=(normal-axis*axis.dot(normal)).normalized()
    view=V((0,-1,.05));view=(view-axis*axis.dot(view)).normalized()
    roll=math.atan2(axis.dot(normal.cross(view)),normal.dot(view))*armwave
    upper=arm@Q(direction('upper_arm'),roll*.18);lower=fore@Q(direction('forearm'),roll*.56)
    absolute('upper_arm.'+side,upper);absolute('forearm.'+side,lower)
    absolute('elbow_roll.'+side,upper.slerp(lower,.5))
    absolute('paw.'+side,wrist@Q(hd,roll))
    ear=(1.4 if rem else .9)*(flutter if gait else breath)
    absolute('ear.'+side,head@rot(ear+2*jump,ear*s+2.4*s*armwave))
   if rem:absolute('ribbon',head@rot(1.8*(flutter if gait else sn)+2*jump,1.6*sn))
   for j in range(5):
    n='tail.'+str(j+1).zfill(2);parent=bones[n][2];lag=math.sin(TAU*t-.32*j)
    # The brush stays behind the arm during locomotion. Root is mostly stable.
    v=(j+1)/5;absolute(n,world[parent]@rot(.85*v*lag+2.0*jump*v,-1.4*v*lag,1.6*v*lag+1.5*dance*v*sn))
  if a.layers:
   for l in a.layers:
    for st in l.strips:
     for bag in st.channelbags:
      for fc in bag.fcurves:
       for k in fc.keyframe_points:k.interpolation='LINEAR'

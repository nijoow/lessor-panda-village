"""Make a new character in an empty Blender scene; no GLB, mesh or action import.
Blender -b --factory-startup --python-exit-code 1 -P build.py -- Repa ATLAS_DIR NEW_DIR
First run atlas.py for the matching MASTER. motion.py supplies newly authored clips.
Source mesh components and their quad sockets stay editable in the blend. Only a
temporary joined copy is exported to the game file (one skin, one paint atlas).
"""
import bpy,bmesh,sys,math,json,hashlib
from pathlib import Path
from mathutils import Vector,Quaternion
import numpy as np
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
who,atlas_dir,out_dir=sys.argv[sys.argv.index('--')+1:]
assert who in ('Repa','Remi')
rem=who=='Remi';out=Path(out_dir).resolve();out.mkdir(exist_ok=True,parents=True);ar=Path(atlas_dir).resolve()
assert not (out/(who+'.blend')).exists() and not (out/(who+'.glb')).exists(), 'New output only'
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene;sc.render.fps=100
A=json.loads((ar/(who+'-atlas.json')).read_text());assert A['name']==who
A['colors']['ear_back']=A['colors'].pop('ear')
cx,fy,S=A['center'],A['floor'],A['scale'];V=Vector;PI=math.pi;TAU=math.tau
sn,cs=math.sin,math.cos
def sm(t):t=max(0.,min(1.,t));return t*t*(3-2*t)
def sat(t):return min(1.,max(0.,t))
def pw(x,p):return math.copysign(abs(x)**p,x)
def px(x):return (x-cx)/S
def pz(y):return (fy-y)/S
def uv(tile,u=0.,v=0.):
 if tile in A['colors']:return A['colors'][tile]
 x,y,X,Y=A['rects'][tile];return ((x+.5+sat(u)*(X-x-1))/A['size'],1-(y+.5+sat(v)*(Y-y-1))/A['size'])
def project(tile,x,z):
 box=A[{'face':'faceBox','belly':'bellyBox','ear':'earBox'}[tile]]
 return (tile,(cx+x*S-box[0])/(box[2]-box[0]),(fy-z*S-box[1])/(box[3]-box[1]))
def physical(c):
 return V((float(c[0]),float(c[1]),float(c[2])))
def path(points,u): # interpolating Hermite curve with bounded endpoint tangents
 a=np.array(points,dtype=float);v=sat(u)*(len(a)-1);i=min(len(a)-2,int(v));t=v-i
 p,q=a[i],a[i+1];m=(a[min(i+1,len(a)-1)]-a[max(i-1,0)])/(1 if i==0 else 2);n=(a[min(i+2,len(a)-1)]-a[i])/(1 if i+1==len(a)-1 else 2)
 return (2*t**3-3*t*t+1)*p+(t**3-2*t*t+t)*m+(-2*t**3+3*t*t)*q+(t**3-t*t)*n
def profile(data,z):
 # Monotone Hermite interpolation: avoids folds between unevenly spaced radii.
 if z<=data[0][0]:return data[0][1:]
 if z>=data[-1][0]:return data[-1][1:]
 import bisect
 i=bisect.bisect_right([p[0] for p in data],z)-1;a,b=data[i],data[i+1];h=b[0]-a[0];t=(z-a[0])/h
 def slope(j,k):
  if j==0:return (data[1][k]-data[0][k])/(data[1][0]-data[0][0])
  if j==len(data)-1:return (data[j][k]-data[j-1][k])/(data[j][0]-data[j-1][0])
  l=(data[j][k]-data[j-1][k])/(data[j][0]-data[j-1][0]);r=(data[j+1][k]-data[j][k])/(data[j+1][0]-data[j][0])
  return 2*l*r/(l+r) if l*r>0 else 0
 return [(2*t**3-3*t*t+1)*a[k]+(t**3-2*t*t+t)*h*slope(i,k)+(-2*t**3+3*t*t)*b[k]+(t**3-t*t)*h*slope(i+1,k) for k in range(1,len(a))]

mat=bpy.data.materials.new(who+' • hand-painted coat');mat.use_nodes=True;bs=mat.node_tree.nodes.get('Principled BSDF')
bs.inputs['Roughness'].default_value=.81;bs.inputs['Specular IOR Level'].default_value=.21
img=bpy.data.images.load(str(ar/(who+'-atlas.png')));img.pack();tex=mat.node_tree.nodes.new('ShaderNodeTexImage');tex.image=img;tex.extension='EXTEND';mat.node_tree.nodes.active=tex;mat.node_tree.links.new(tex.outputs['Color'],bs.inputs['Base Color'])
parts=[]
class Mesh:
 def __init__(self,name):self.name=name;self.verts=[];self.tags=[];self.weights=[];self.faces=[];self.uvs=[]
 def v(self,p,w,tag='coat'):
  self.verts.append(physical(p));self.weights.append({w:1} if isinstance(w,str) else {k:v for k,v in w.items() if v>1e-7});self.tags.append((tag,0,0) if isinstance(tag,str) else tag);return len(self.verts)-1
 def f(self,ids,tags=None):
  ids=list(ids);tags=list(tags) if tags is not None else [self.tags[v] for v in ids]
  if tags[0][0] in ('palm','foot') and max(v[1] for v in tags)-min(v[1] for v in tags)>.63:tags=[(k,1 if a<.09 else a,b) for k,a,b in tags]
  self.faces.append(ids);self.uvs.append([uv(*v) for v in tags])
 def join(self,row,nxt):
  assert len(row)==len(nxt)
  for k in range(len(row)):h=(k+1)%len(row);self.f((row[k],row[h],nxt[h],nxt[k]))
 def cap(self,row,p,w,tag):
  v=self.v(p,w,tag)
  for k in range(len(row)):self.f([row[k],row[(k+1)%len(row)],v])
 def finish(self):
  me=bpy.data.meshes.new(self.name+' • control cage');me.from_pydata(self.verts,[],self.faces);me.update()
  ob=bpy.data.objects.new(self.name,me);sc.collection.objects.link(ob);me.materials.append(mat);lay=me.uv_layers.new(name='Paint')
  for p,us in zip(me.polygons,self.uvs):
   p.use_smooth=True
   for li,t in zip(p.loop_indices,us):lay.data[li].uv=t
  bm=bmesh.new();bm.from_mesh(me);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(me);bm.free();me.update()
  groups={n:ob.vertex_groups.new(name=n) for n in sorted({n for w in self.weights for n in w})}
  for i,d in enumerate(self.weights):
   assert abs(sum(d.values())-1)<1e-5 and len(d)<=4,(i,d)
   for n,w in d.items():groups[n].add([i],w,'REPLACE')
  parts.append(ob);return ob

# Z sections are measured on each MASTER, not on another 3D character.
hs=[(112,6,7,7),(116,46,36,45),(124,75,61,66),(141,111,91,101),(165,147,119,134),(190,170,132,151),(216,185,141,161),(241,195,148,167),(269,202,151,167),(285,204,151,165),(306,200,146,158),(325,192,135,148),(343,179,117,132),(356,157,94,110),(365,123,68,92),(371,75,42,59),(374,12,12,15)]
if rem:hs=[(y+5.5 if y>185 else y+7,x*.979,f*1.005,b*.98) for y,x,f,b in hs]
def hparams(z):
 y=fy-z*S;return [r/S for r in profile(hs,y)]
def hpoint(a,z):
 rx,front,back=hparams(z);sa,ca=sn(a),cs(a);x=rx*pw(sa,1.04);y=(.012 if rem else .004)-(front if ca>=0 else back)*pw(ca,1.09)
 yf=fy-z*S
 # Short, directional coat tips at the cheek outline, fading out on front/rear.
 shift=(6. if rem else 0.);lateral=math.atan2(ca,abs(sa))
 # Short scallops change direction through depth. No ridge wraps a whole
 # latitude of the skull. Smooth compact lobes give a quiet 90-degree view.
 wave=0.
 for yy,l,at in [(232,4.5,.13),(269,5.2,-.09),(306,4.6,.11),(337,3.6,-.10)]:
  along=lateral-at
  t=(yf-shift-yy-26*along)/12
  lift=math.exp(-1.7*t*t-1.7*(along/.34)**2)
  wave+=l*lift
 x+=math.copysign(wave/S,x);z-=wave/S*.36
 if ca>0:
  zm=pz(326 if rem else 311)
  snout=.125*math.exp(-1.55*((x/.395)**2+((z-zm)/.26)**2))
  cheek=.040*math.exp(-1.8*(((abs(x)-.65)/.27)**2+((z-pz(326))/.25)**2))
  y-=(snout+cheek+.068*math.exp(-((x/.57)**2+((z-pz(273))/.50)**2)))*ca**.7
 return V((x+(.042 if rem else 0),y,z))
def faceY(x,z):
 rx,*_=hparams(z);a=math.asin(pw(max(-.998,min(.998,(x-(.042 if rem else 0))/max(.01,rx))),1/1.04));return hpoint(a,z).y
def faceP(artx,arty,depth=0):
 x,z=px(artx),pz(arty);return V((x,faceY(x,z)-depth,z))
head=Mesh('01 • Head and cheek silhouette');rows=[];N=96
ys=sorted(set([v[0] for v in hs]+[float(y)for y in range(math.ceil(hs[0][0]),math.floor(hs[-1][0]),4)]))
for yr in ys:
 row=[]
 for k in range(N):
  a=TAU*k/N;p=hpoint(a,pz(yr));row.append(head.v(p,'head',project('face',p.x,p.z)))
 if rows:
  prev=rows[-1]
  for k in range(N):
   h=(k+1)%N;ids=(prev[k],prev[h],row[h],row[k]);head.f(ids,None if cs(TAU*(k+.5)/N)>.0 else [('coat',0,0)]*4)
 rows.append(row)
head.cap(rows[0],(0,0,pz(ys[0])+0.002),'head','coat');head.cap(rows[-1],(0,0,pz(ys[-1])-.003),'head','coat');head.finish()

def stem(mesh,points,radii,bone,color,rings=10,n=12):
 prev=None
 for j in range(rings+1):
  t=j/rings;p=physical(path(points,t));ax=physical(path(points,min(t+.002,1))-path(points,max(t-.002,0))).normalized()
  k=V((0,1,0)) if abs(ax.y)<.91 else V((1,0,0));i=ax.cross(k).normalized();b=ax.cross(i).normalized()
  rv=np.atleast_1d(path(radii,t));rx,ry=rv[0],rv[-1]
  row=[mesh.v(p+i*max(.0008,rx)*cs(TAU*h/n)+b*max(.0008,ry)*sn(TAU*h/n),bone,color) for h in range(n)]
  if prev is not None:mesh.join(prev,row)
  else:mesh.cap(row,p-ax*.001,bone,color)
  prev=row
 mesh.cap(row,p+ax*.001,bone,color)

hair=Mesh('02 • Crown flicks')
# Three small furry crests, leaning against one another, not symmetrical cones.
for ax,ay,tipx,tipy,w in ([(-.18,136,-.30,110,.112),(-.045,136,-.105,95,.14),(.086,133,.22,104,.111)] if not rem else [(-.18,143,-.30,123,.11),(-.025,145,-.155,109,.135),(.098,140,.196,119,.105)]):
 start=(ax,-.10,pz(ay)-.038);tip=(tipx,-.095,pz(tipy));mid=tuple(np.array(start)*.40+np.array(tip)*.60+np.array([.008,-.014,.012]))
 stem(hair,[start,mid,tip],[(w,.135),(w*.78,.105),(.008,.012)],'head','coat',10,18)
hair.finish()

ears=Mesh('03 • Cupped ears'); earLoc={}
for sign,suf in [(-1,'L'),(1,'R')]:
 eb=A['earBox'];ex=(150 if not rem else 161);ey=(178 if not rem else 183);earBias=(.158 if rem else .025) if sign>0 else 0;centerx=abs(px(ex))*sign+earBias;cz=pz(ey)
 # Trace the unobstructed ear contour from the MASTER. The back is convex,
 # the rim rolls forward, and the coloured inner bowl falls behind that rim.
 edge=[(101,235),(88,209),(85,176),(88,141),(99,108),(114,94),(131,93),(157,100),(184,115),(210,137),(208,171),(175,214),(142,240)]
 if rem:edge=[(x+16,y+5) for x,y in edge]
 coords=[]
 for j in range(len(edge)):
  a,b,c,d=[np.array(edge[(j+i)%len(edge)],float) for i in (-1,0,1,2)]
  for k in range(4):
   t=k/4;coords.append(.5*(2*b+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t**3))
 row0=None;prev=None
 for frac,dep,tag in [(.045,.36,'ear'),(.48,.33,'ear'),(.82,.25,'ear'),(.965,.13,'ear'),(1.,.032,'ear'),(.982,-.040,'image'),(.89,-.083,'image'),(.74,-.079,'image'),(.52,-.036,'image'),(.28,-.010,'image'),(.05,-.004,'image')]:
  row=[]
  for tx,ty in coords:
   xx=ex+(tx-ex)*frac;yy=ey+(ty-ey)*frac;x=abs(px(xx))*sign+earBias;z=pz(yy);y=dep-.12*(z-cz)+.64*(abs(x)-abs(centerx))
   tg=('ear',(xx-eb[0])/(eb[2]-eb[0]),(yy-eb[1])/(eb[3]-eb[1])) if tag=='image' else 'ear'
   # Use a separate tile name for the printed ear and its uniformly brown back.
   if tg=='ear':tg='ear_back'
   row.append(ears.v((x,y,z),'ear.'+suf,tg))
  if prev is not None:
   for k in range(len(row)):
    h=(k+1)%len(row);ids=[prev[k],prev[h],row[h],row[k]]
    if ears.tags[prev[k]][0]=='ear_back' and tag=='image':ears.f(ids,[('ear_back',0,0)]*4)
    else:ears.f(ids)
  else:row0=row
  prev=row
 ears.cap(row0,(centerx,.363,cz),'ear.'+suf,'ear_back');ears.cap(prev,(centerx,-.003,cz),'ear.'+suf,('ear',(ex-eb[0])/(eb[2]-eb[0]),(ey-eb[1])/(eb[3]-eb[1])))
 earLoc[suf]=(V((centerx*.92,.08,cz-.20)),V((centerx*1.10,.00,cz+.32)))
ears.finish()

face=Mesh('04 • Expression')
def lens(xp,yp,rx,rz,thick,col,angle=0,shape=2,n=48,basedep=.003,nose=False):
 ang=math.radians(angle);prev=None
 for radius,dl in [(1,-.005),(.998,.002),(.94,thick*.34),(.78,thick*.64),(.53,thick*.86),(.25,thick*.97),(.035,thick)]:
  row=[]
  for k in range(n):
   a=k*TAU/n;u=pw(cs(a),2/shape)*radius;v=pw(sn(a),2/shape)*radius
   dx=u*rx*(.91-.22*v if nose else 1);dy=v*rz;xx=xp+dx*cs(ang)-dy*sn(ang);yy=yp+dx*sn(ang)+dy*cs(ang)
   row.append(face.v(faceP(xx,yy,basedep+dl),'head',('iris',u*.5+.5,v*.5+.5) if col=='iris' else col))
  if prev is None:face.cap(row,faceP(xp,yp,basedep-.014),'head',('iris',.5,.5) if col=='iris' else col)
  else:face.join(prev,row)
  prev=row
 face.cap(prev,faceP(xp,yp,basedep+thick),'head',('iris',.5,.5) if col=='iris' else col)
def line(points,r,col,depth=.007):
 c=[faceP(x,y,depth) for x,y in points];rad=r/S
 pts=[c[0].lerp(c[1],-.09),*c,c[-1].lerp(c[-2],-.09)]
 sizes=[.12*rad]+[rad]*len(c)+[.12*rad]
 stem(face,pts,[(v,v*.88)for v in sizes],'head',col,len(pts)*3,10)
if rem:
 for x,sg in [(202,-1),(342,1)]:
  lens(x,284,23.2,25.0,.063,'iris',sg*2)
  # Explicit catchlights hold in side view and in the unlit Blender editor.
  lens(x-4.0*sg,272.5,6.1,6.35,.004,'white',basedep=.061)
  lens(x+10.8*sg,287.6,2.05,2.15,.003,'white',basedep=.060)
  for dx,dy,reach,lift in [(14,-13,4,11),(18,-10,10,11),(20,-6,13,7)]:
   line([(x+dx*sg,284+dy),(x+(dx+reach*.67)*sg,284+dy-2),(x+(dx+reach)*sg,284+dy-lift)],1.9,'ink',.012)
 lens(268,300,12.6,7.5,.043,'nose',nose=True)
 lens(268.4,328,15.3,17.3,.010,'ink',shape=2.3,basedep=.009)
 lens(268.4,327.8,11.9,13.8,.006,'mouth',basedep=.021)
 lens(268.9,333,10.6,7.4,.004,'tongue',basedep=.032)
 line([(244,312),(247,317),(254,320),(261,318),(268,312),(274,317),(281,320),(287,318),(292,312)],2.3,'ink',.033)
else:
 for x,sg in [(201,-1),(347,1)]:lens(x,274,26.5,7.9,.016,'ink',sg*4.4,3.65)
 lens(273,285,12.9,7.25,.043,'nose',nose=True)
 line([(251,299),(255,304),(261,305),(267,303),(273,298),(279,303),(285,305),(291,304),(294,299)],2.35,'ink',.014)
face.finish()

coat=Mesh('05 • Continuous coat, shoulders and legs')
# A quad cage with two actual shoulder sockets and a divided pelvis; all four
# limbs grow from the same closed skin. No intersecting arm/sleeve/body shells.
TN=56;torso=[];W=1. if not rem else .963
sections=[(.485,.623,.414,.418),(.57,.646,.455,.439),(.68,.653,.48,.447),(.79,.641,.489,.442),(.87,.62,.477,.43),(.94,.602,.451,.414),(1.00,.588,.448,.40),(1.075,.565,.429,.385),(1.14,.540,.405,.367),(1.20,.511,.373,.339),(1.265,.455,.324,.298),(1.31,.359,.26,.256),(1.348,.23,.18,.182)]
def bodyW(z,x,side=None):
 # Wide plush haunches need an intermediate, level cross-section. The
 # foot and thigh can swing at the normal gait speed without concertina
 # folds behind the knee. Blend the two sides across the shared crotch.
 if z>=.80:
  h=sm((z-.78)/.40);return {'pelvis':1-h,'spine':h}
 r=sm((x+.136)/.272)
 if side:
  link=sm((z-.20)/.23);r=link*r+(1-link)*(side=='R')
 if z<=.423:
  t=sat((z-.166)/(.423-.166));t=.86*t+.14*sm(t);ac=(('foot',1-t),('haunch',t));base=0
 else:
  t=sat((z-.423)/(.80-.423));t=.86*t+.14*sm(t);ac=(('haunch',1-t),);base=t
 w={'pelvis':base}
 for n,val in ac:
  w[n+'.L']=val*(1-r);w[n+'.R']=val*r
 return w
for j,(z,rx,rf,rb) in enumerate(sections):
 row=[]
 for k in range(TN):
  a=TAU*k/TN;ss,cc=sn(a),cs(a);zz=z if j else .367+.123*abs(ss)**1.25
  x=W*rx*pw(ss,.94);y=.010-(rf if cc>0 else rb)*pw(cc,.98)
  # Reserve a real underarm hollow in the lateral chest. The frontal belly
  # and the broad weight-bearing haunch remain full.
  x-=math.copysign(.126*math.exp(-((zz-.907)/.221)**2-((y+.030)/.35)**2)*abs(ss)**6,x)
  if cc>0:y-=.025*math.exp(-1.4*((x/.37)**2+((zz-.72)/.35)**2))*cc
  row.append(coat.v((x,y,zz),bodyW(zz,x),project('belly',x,zz)))
 torso.append(row)
lo,hi,half=5,10,5
for j in range(len(sections)-1):
 for k in range(TN):
  if lo<=j<hi and any(mid-half<=k<mid+half for mid in (TN//4,3*TN//4)):continue
  h=(k+1)%TN
  ids=[torso[j][k],torso[j][h],torso[j+1][h],torso[j+1][k]]
  coat.f(ids,None if cs(TAU*(k+.5)/TN)>0 else [('coat',0,0)]*4)
coat.cap(torso[-1],(0,0,1.354),'spine','coat')

bones={};arm_measure={};leg_measure={}
def bone(name,h,t,parent):bones[name]=[V(h),V(t),parent]
bone('root',(0,0,0),(0,0,.145),None);bone('pelvis',(0,.01,.605),(0,.012,.905),'root')
bone('spine',(0,.012,.905),(0,.004,1.268),'pelvis');bone('head',(0,.004,1.242),(0,-.015,2.20),'spine')
# The crotch bridge is shared by both D-shaped leg openings.
front=torso[0][0];back=torso[0][TN//2];crotch=[front]
for j in range(1,9):
 t=j/9;p=coat.verts[front].lerp(coat.verts[back],t);p.z-=.066*sn(PI*t)
 crotch.append(coat.v(p,bodyW(p.z,p.x),'coat'))
crotch.append(back)
for s,suf in [(-1,'L'),(1,'R')]:
 mid=TN//4 if s>0 else 3*TN//4
 socket=[torso[lo][k] for k in range(mid-half,mid+half+1)]+[torso[j][mid+half] for j in range(lo+1,hi+1)]+[torso[hi][k] for k in range(mid+half-1,mid-half-1,-1)]+[torso[j][mid-half] for j in range(hi-1,lo,-1)]
 av=sum((coat.verts[i] for i in socket),V())/len(socket)
 def socketA(i):
  p=coat.verts[i];return math.atan2((p.y-av.y)/.22,(p.z-av.z)/.165)
 socket.sort(key=socketA);offset=socketA(socket[0]);prev=socket;n=len(prev)
 # t, center X/Y/Z, section radii, local outward normal inclination (away from +X, degrees)
 arm=[(.00,.595,-.018,1.105,.152,.176,28),(.08,.624,-.028,1.076,.170,.183,42),(.17,.651,-.043,1.035,.174,.183,56),
      (.27,.674,-.061,.985,.169,.174,65),(.36,.696,-.078,.938,.161,.168,70),(.43,.710,-.095,.903,.156,.162,72),
      (.50,.725,-.113,.868,.154,.162,73),(.58,.740,-.13,.827,.150,.162,75),(.65,.751,-.143,.792,.146,.159,76),
      (.71,.760,-.151,.756,.150,.167,77),(.77,.769,-.16,.716,.162,.178,78),(.84,.776,-.168,.676,.165,.183,79),
      (.90,.783,-.174,.631,.149,.165,80),(.953,.787,-.177,.599,.116,.131,81),(.986,.790,-.178,.576,.064,.075,82)]
 dw=.951 if rem else 1;dz=.012 if rem else 0;scalar=.946 if rem else 1
 def ac(i):
  t,x,y,z,*_=arm[i];d=sm((t-.10)/.65)
  # Narrow the shoulder crown; leave air between the hanging palm and the
  # weight-bearing flank. Remi's MASTER has a slightly more open arm silhouette.
  x=x*dw-.034*(1-d)+(.083 if rem else .073)*d
  return V((s*x,y-.053*d,z+dz-(.053 if not rem else -.020)*d))
 sh=V((s*.511*dw,-.005,1.139+dz));el=ac(5);wrist=ac(9);end=ac(len(arm)-1)+V((s*.002,-.001,-.011))
 bone('clavicle.'+suf,(s*.245,-.005,1.175),sh,'spine');bone('upper_arm.'+suf,sh,el,'clavicle.'+suf)
 bone('forearm.'+suf,el,wrist,'upper_arm.'+suf);bone('elbow_roll.'+suf,el,el.lerp(wrist,.39),'upper_arm.'+suf);bone('paw.'+suf,wrist,end,'forearm.'+suf)
 arm_measure[suf]=[]
 for j,(t,_,_,_,r,depth,tilt) in enumerate(arm):
  c=ac(j);ang=math.radians(tilt);top=V((s*sn(ang),0,cs(ang)));ey=V((0,1,0))
  elbow=sm((t-.21)/.45);hand=sm((t-.62)/.20);clav=.55*(1-sm(t/.22));core=.25*(1-sm(t/.105))
  weights={'spine':core,'clavicle.'+suf:clav,'upper_arm.'+suf:(1-core-clav)*(1-elbow),'forearm.'+suf:(1-core-clav)*elbow*(1-hand),'paw.'+suf:(1-core-clav)*elbow*hand}
  # A half-roll helper divides the twist at the elbow across two rotations.
  # Linear glTF skinning then retains the section instead of wringing the arm.
  if .00001<elbow<.99999 and hand==0:
   width=1-core-clav;weights['upper_arm.'+suf]=width*max(0,1-2*elbow);weights['forearm.'+suf]=width*max(0,2*elbow-1)
   weights['elbow_roll.'+suf]=width*(1-abs(2*elbow-1))
  row=[]
  for k in range(n):
   a=offset+TAU*k/n;rr=r*(1+.033*cs(3*a-.4)*sm((t-.70)/.20))
   pos=c+top*rr*scalar*(1+.055*sm((t-.65)/.18))*cs(a)+ey*depth*scalar*sn(a)
   if j<4:
    # Surface the complete shoulder cap from the actual socket to the elbow:
    # nested intermediate rings, not circles cutting through one another.
    theta=math.radians(arm[4][6]);e=ac(4)+V((s*sn(theta),0,cs(theta)))*(arm[4][4]*scalar*cs(a))+ey*arm[4][5]*scalar*sn(a)
    start=coat.verts[socket[k]];upper=max(0,cs(a));U=(.17,.38,.60,.81)[j]
    c1=start+V((s*(.017+.082*upper),0,-.009+.024*upper));c2=e+V((-s*(.012+.025*upper),.012,.031+.050*upper))
    pos=start*(1-U)**3+c1*3*(1-U)**2*U+c2*3*(1-U)*U**2+e*U**3
   row.append(coat.v(pos,weights,('palm',(a/TAU)%1,t)))
  if j==0:
   for k in range(n):h=(k+1)%n;coat.f([prev[k],prev[h],row[h],row[k]],[('coat',0,0)]*4)
  else:coat.join(prev,row)
  if j in (4,5,6):arm_measure[suf].append([coat.verts[i][:]for i in row])
  prev=row
 coat.cap(prev,end,'paw.'+suf,('palm',.87,.999))
 # Bifurcate one shared pelvis ring into two clean leg rings. The sole/toes
 # have their own profile and weights, rather than a sphere added to the shin.
 base=torso[0][:TN//2+1] if s>0 else [torso[0][(-k)%TN]for k in range(TN//2+1)]
 base+=list(reversed(crotch[1:-1]));fc=.372*W
 def legA(i):
  p=coat.verts[i];return math.atan2((p.y-.005)/.31,(s*p.x-fc)/.27)
 base.sort(key=legA);offset=legA(base[0]);prev=base;n=len(prev)
 hip=V((s*.352*W,.017,.615));knee=V((s*.366*W,-.108,.352));ankle=V((s*.387*W,.010,.144));toe=V((s*.389*W,-.318,.081))
 bone('haunch.'+suf,(s*.36*W,-.047,.423),(s*.36*W,-.045,.51),'pelvis');bone('thigh.'+suf,hip,knee,'pelvis');bone('shin.'+suf,knee,ankle,'thigh.'+suf);bone('foot.'+suf,ankle,toe,'shin.'+suf)
 # z,x station,y station,width,depth,extra height along the outer hip
 leg=[(.317,.342,.002,.298,.337,.087),(.298,.355,-.010,.280,.310,.058),(.278,.363,-.024,.264,.293,.043),
      (.253,.370,-.039,.252,.283,.032),(.227,.377,-.063,.258,.293,.023),(.196,.383,-.108,.273,.319,.014),
      (.157,.390,-.154,.291,.343,.007),(.112,.394,-.177,.295,.353,.001),(.074,.395,-.184,.282,.341,0),
      (.041,.394,-.183,.257,.316,0),(.018,.393,-.181,.214,.266,0),(.008,.390,-.178,.162,.20,0)]
 footScale=.972 if rem else 1.025;leg_measure[suf]=[]
 def turnout(pt,angle):
  xx,yy,zz=pt;ox=s*.387*W;oy=.01;dx,dy=xx-ox,yy-oy
  return V((ox+dx*cs(angle)-dy*sn(angle),oy+dx*sn(angle)+dy*cs(angle),zz))
 for j,(zz,xc,yc,rx,ry,lift) in enumerate(leg):
  ring=[]
  for k in range(n):
   a=offset+TAU*k/n;dx=cs(a);dy=sn(a);z=zz+lift*(dx*.5+.5);x=s*(xc*W+rx*footScale*pw(dx,.91))
   grooves=math.exp(-((abs(dx)-.36)/.106)**2)*.039*max(0,-dy)**2*sm((.22-z)/.12)
   y=yc+ry*footScale*pw(dy,.91)+grooves
   d=bodyW(z,x,suf)
   ring.append(coat.v(turnout((x,y,z),s*.135*(1-sm((z-.15)/.18))),d,('foot',(a/TAU)%1,1-z/.59)))
  if j==0:
   for k in range(n):h=(k+1)%n;coat.f([prev[k],prev[h],ring[h],ring[k]],[('coat',0,0)]*4)
  else:coat.join(prev,ring)
  prev=ring
 # Broad underside for a main pad and three toe beans. The footprint is planar
 # across the lowest support loop and rounds up toward the outer corners.
 def soleuv(p):return ('sole',.5+(s*p.x-.39*W)/(.55*footScale),.47+(p.y+.18)/(.66*footScale))
 ring=[]
 for k in range(n):
  a=offset+TAU*k/n;p=V((s*(.39*W+.125*footScale*cs(a)),-.178+.156*footScale*sn(a),.003))
  ring.append(coat.v(turnout(p,s*.135),'foot.'+suf,soleuv(p)))
 for k in range(n):
  h=(k+1)%n;ids=[prev[k],prev[h],ring[h],ring[k]];coat.f(ids,[soleuv(coat.verts[i]) for i in ids])
 sole=V((s*.39*W,-.178,.003));coat.cap(ring,turnout(sole,s*.135),'foot.'+suf,soleuv(sole));leg_measure[suf]=[coat.verts[i][:]for i in ring]
coatObj=coat.finish()
# Remove unreferenced interior grid points from the rectangular sockets.
bm=bmesh.new();bm.from_mesh(coatObj.data);loose=[v for v in bm.verts if not v.link_faces];bmesh.ops.delete(bm,geom=loose,context='VERTS');bm.to_mesh(coatObj.data);bm.free();coatObj.data.update()

for side,(h,t) in earLoc.items():bone('ear.'+side,h,t,'head')
if rem:
 bow=Mesh('06 • Folded coral bow');knot=V((px(379),-.49,pz(162)))
 bone('ribbon',knot,knot+V((.16,0,-.074)),'head')
 # Rounded ribbon panels with a pinched middle and a convex folded back.
 # Their depth follows the forehead without copying its silhouette.
 ang=math.radians(-24);ax=V((cs(ang),0,sn(ang)));up=V((-sn(ang),0,cs(ang)))
 def bowp(x,z,depth):
  p=knot+ax*x+up*z;ground=faceY(knot.x,knot.z)
  tangent=.54*(p.x-knot.x)+.68*(p.z-knot.z)
  curvature=max(-.18,min(.22,faceY(p.x,p.z)-ground))
  p.y=ground-.022+.61*tangent+.39*curvature+depth
  # On the inner wing, cushion the cloth on the rising forehead.
  return p
 for sign in (-1,1):
  p0=None
  for t,r,z,halfD in [(0,.043,.00,.05),(.15,.085,.002,.065),(.32,.132,.008,.079),(.55,.180,.012,.087),(.72,.203,.009,.086),(.84,.200,.004,.075),(.93,.162,0,.061),(.982,.092,-.002,.040),(.998,.027,0,.017)]:
   row=[]
   for k in range(40):
    a=TAU*k/40;yy=cs(a);zz=pw(sn(a),.78)
    dep=halfD*pw(yy,.74)+.028*math.exp(-(zz/.20)**2)*sm((.90-t)/.35) if yy<0 else halfD*yy
    row.append(bow.v(bowp(sign*t*(.414 if sign<0 else .393),z+r*zz,dep),'ribbon','ribbon'))
   if p0 is None:bow.cap(row,bowp(0,0,0),'ribbon','ribbon_shadow')
   else:bow.join(p0,row)
   p0=row
  bow.cap(row,bowp(sign*(.415 if sign<0 else .394),0,0),'ribbon','ribbon')
 # Knot is a soft rectangular twist, not a ball.
 prev=None
 for j in range(13):
  a=-PI/2+.03+(PI-.06)*j/12;row=[]
  for k in range(28):
   b=k*TAU/28;row.append(bow.v(bowp(.094*pw(sn(a),.65),.105*pw(cs(a),.6)*pw(sn(b),.78),-.031+.106*pw(cs(a),.65)*pw(cs(b),.81)),'ribbon','ribbon_light'))
  if prev is None:bow.cap(row,bowp(-.094,0,-.031),'ribbon','ribbon_light')
  else:bow.join(prev,row)
  prev=row
 bow.cap(prev,bowp(.094,0,-.031),'ribbon','ribbon_light');bow.finish()

# Curled tail: the changing ellipses follow an arc in depth AND sideways.
# Both caps are round, and the surface UV measures distance along the curve.
tail=Mesh('07 • Ringed brush');P=np.array([[.18,.295,.545],[.365,.49,.424],[.615,.72,.349],[.88,.934,.353],[1.095,1.096,.439],[1.278,1.213,.608],[1.375,1.263,.799],[1.398,1.278,.92]])
P[:,0]=.18+(P[:,0]-.18)*.87
if rem:P[:,0]*=.985;P[:,1]*=1.025
R=[.122,.201,.274,.332,.372,.401,.414,.414]
endAxis=V((.42,.30,.856)).normalized()
P[-2]=P[-1]-np.array(endAxis)*.148
def tailAxis(t):
 return V((.70,.62,.35)).normalized().lerp(endAxis,sm((t-.13)/.585)).normalized()
def centerline(t):
 if t<=.76:
  return physical(path(P,t/.76))
 alpha=(t-.76)/.24*PI/2;axis=endAxis
 return physical(P[-1])+axis*(.402*sn(alpha))
def radius(t):
 if t<=.76:return float(path(R,t/.76))
 return max(.003,R[-1]*cs((t-.76)/.24*PI/2))
stations=[0,.225,.438,.656,.835,1]
for j in range(5):bone('tail.'+str(j+1).zfill(2),centerline(stations[j]),centerline(stations[j+1]),'pelvis' if j==0 else 'tail.'+str(j).zfill(2))
tt=np.linspace(0,1,69);lengths=np.r_[0,np.cumsum([float((centerline(b)-centerline(a)).length) for a,b in zip(tt,tt[1:])])];lengths/=lengths[-1]
prev=None
for j,t in enumerate(tt):
 c=centerline(t);axis=tailAxis(t)
 yref=V((0,1,0));ye=(yref-axis*yref.dot(axis)).normalized();xe=ye.cross(axis).normalized()
 centers=np.array([-.08,.102,.333,.545,.748,.945]);ix=max(0,min(4,int(np.searchsorted(centers,t)-1)));mix=sm((t-centers[ix])/(centers[ix+1]-centers[ix]))
 ns=['pelvis']+['tail.'+str(j+1).zfill(2)for j in range(5)];ww={ns[ix]:1-mix,ns[ix+1]:mix};row=[]
 for k in range(48):
  a=TAU*k/48;p=c+(ye*.91*cs(a)+xe*sn(a))*radius(t);row.append(tail.v(p,ww,('tail',float(lengths[j]),k/48)))
 if prev is not None:
  for k in range(48):
   h=(k+1)%48;ids=(prev[k],prev[h],row[h],row[k]);us=[tail.tags[i]for i in ids]
   if h==0:us=[(v,u,(1 if a==0 else a)) for v,u,a in us]
   tail.f(ids,us)
 else:tail.cap(row,c-axis*.03,'pelvis',('tail',0,.5))
 prev=row
tail.cap(row,centerline(1)+axis*.001,'tail.05',('tail',1,.5));tail.finish()
# Armature and animation are built here from the new control points.
ad=bpy.data.armatures.new(who+' • original rig');rig=bpy.data.objects.new(who+'Rig',ad);sc.collection.objects.link(rig);bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
for n,(h,t,parent) in bones.items():
 b=ad.edit_bones.new(n);b.head=h;b.tail=t;b.roll=0
 if parent:b.parent=ad.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')
for ob in parts:ob.parent=rig;mod=ob.modifiers.new('Character skin','ARMATURE');mod.object=rig
rig.show_in_front=False;rig.data.display_type='STICK'
from motion import animate
animate(rig,bones,who)
rig.animation_data.action=bpy.data.actions[who+'Idle'];sc.frame_set(0)
# Save the editable source before joining a disposable export copy.
for ob in parts:ob['authoring']='New mesh from MASTER landmarks + VIEWS depth'
rig['reference_sha256']=A['referenceSHA256'];rig['character']=who;rig['authoring']='Blank Blender scene, new mesh, armature and actions'
for screen in bpy.data.screens:
 for area in screen.areas:
  if area.type=='VIEW_3D':
   space=area.spaces.active;space.shading.type='SOLID';space.shading.color_type='TEXTURE';space.shading.light='STUDIO';space.overlay.show_overlays=False
   view=space.region_3d;view.view_rotation=Quaternion((1,0,0),math.radians(90));view.view_perspective='ORTHO';view.view_location=(.28,0,1.36);view.view_distance=4.85
bpy.ops.object.select_all(action='DESELECT');bpy.context.view_layer.objects.active=parts[0]
sc.world=bpy.data.worlds.new('Ambient');cages={o.name:{'vertices':len(o.data.vertices),'quads':sum(len(p.vertices)==4 for p in o.data.polygons)}for o in parts}
bpy.ops.wm.save_as_mainfile(filepath=str(out/(who+'.blend')))
for ob in parts:ob.select_set(True)
bpy.context.view_layer.objects.active=parts[0];bpy.ops.object.join();skin=bpy.context.view_layer.objects.active;skin.name=who+'Skin';rig.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(out/(who+'.glb')),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='ACTIONS',export_force_sampling=True,export_frame_step=1,export_def_bones=True,export_extras=True)
report={'character':who,'source':'factory empty; no 3D imports','referenceSHA256':A['referenceSHA256'],'components':cages,'joints':list(bones),'actions':[a.name for a in bpy.data.actions],'elbowLoops':arm_measure,'soles':leg_measure,'shoulders':{s:bones['upper_arm.'+s][0][:] for s in ('L','R')},'nativeBlendSHA256':hashlib.sha256((out/(who+'.blend')).read_bytes()).hexdigest(),'glbSHA256':hashlib.sha256((out/(who+'.glb')).read_bytes()).hexdigest()}
(out/(who+'-geometry.json')).write_text(json.dumps(report,indent=2));print('BUILT',who,cages,report['glbSHA256'])

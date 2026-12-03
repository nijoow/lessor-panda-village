"""Blender -b canon-v1/NAME.blend --python-exit-code 1 -P sculpt.py -- PAINT NEW_OUT.
Preserves the accepted body and all original rig actions. Rebuilds the face with a
closed mouth pocket and sliding lids, a compact expression rig and a shared PBR atlas.
"""
import sys,json,math,hashlib,bpy,bmesh
from pathlib import Path
from mathutils import Vector as V
from mathutils.bvhtree import BVHTree
import numpy as np
sys.dont_write_bytecode=True;sys.path.insert(0,str(Path(__file__).resolve().parent))
from surface import Surface,sm,curve4
paint,out=map(lambda v:Path(v).resolve(),sys.argv[sys.argv.index('--')+1:]);out.mkdir(exist_ok=True,parents=True)
sc=bpy.context.scene;rig=next(o for o in sc.objects if o.type=='ARMATURE');who=rig['character'];rem=who=='Remi'
assert not (out/(who+'.blend')).exists() and not (out/(who+'.glb')).exists()
source=Path(bpy.data.filepath);srcsha=hashlib.sha256(source.read_bytes()).hexdigest()
assert srcsha=={'Repa':'abb278c9f8b1a8a6ca7aefc58eed734026c95688ea6cd037d04fc426f102d79c','Remi':'981ec8ec4e0b8c897d96929a23fc162b5869112a49dbacd9b32d91f407bdd38c'}[who]
meta=json.loads((paint/(who+'-paint.json')).read_text());old=meta['old'];S=old['scale'];cx=old['center'];floor=old['floor'];Tau=math.tau;PI=math.pi
oldobj={int(o.name[:2]):o for o in sc.objects if o.type=='MESH' and o.name[:2].isdigit()}
coat=oldobj[5];key_names=['Blink.L','Blink.R','Smile','JawOpen','MouthRound','BrowUp']
def uv(tile,u=.5,v=.5):
 if tile not in meta['rects']:return meta['swatches'][tile]
 x,y,X,Y=meta['rects'][tile];return ((x+.5+max(0,min(1,u))*(X-x-1))/2048,1-(y+.5+max(0,min(1,v))*(Y-y-1))/2048)
def classify(uv0):
 u,v=uv0;x=u*old['size'];y=(1-v)*old['size']
 for n,(a,b,c,d) in old['rects'].items():
  if a-.01<=x<=c+.01 and b-.01<=y<=d+.01:return n,(x-a-.5)/(c-a-1),(y-b-.5)/(d-b-1)
 n=min(old['colors'],key=lambda k:(old['colors'][k][0]-u)**2+(old['colors'][k][1]-v)**2)
 return ('earback' if n=='ear' else n),.5,.5
def project(x,z):
 a,b,c,d=old['faceBox'];return uv('face',(cx+x*S-a)/(c-a),(floor-z*S-b)/(d-b))
def pointuv(p):return project(p.x,p.z)
def furUV(p):return uv('fur',(.5+math.atan2(p.y,p.x)/Tau)%1,1-min(1,max(0,p.z/2.72)))
mat=bpy.data.materials.new(who+' • coat, eye, velvet & satin');mat.use_nodes=True;bs=mat.node_tree.nodes.get('Principled BSDF')
def texture(suffix,kind):
 im=bpy.data.images.load(str(paint/(who+'-'+suffix+'.png')),check_existing=False);im.colorspace_settings.name=kind;im.pack()
 node=mat.node_tree.nodes.new('ShaderNodeTexImage');node.image=im;node.extension='EXTEND';return node
color=texture('color','sRGB');pack=texture('orm','Non-Color');norm=texture('normal','Non-Color');bs.inputs['Specular IOR Level'].default_value=.33
sep=mat.node_tree.nodes.new('ShaderNodeSeparateColor');normal=mat.node_tree.nodes.new('ShaderNodeNormalMap');normal.inputs['Strength'].default_value=.55
for a,b in [(color.outputs['Color'],bs.inputs['Base Color']),(pack.outputs['Color'],sep.inputs['Color']),(sep.outputs['Green'],bs.inputs['Roughness']),(sep.outputs['Blue'],bs.inputs['Metallic']),(norm.outputs['Color'],normal.inputs['Color']),(normal.outputs['Normal'],bs.inputs['Normal'])]:mat.node_tree.links.new(a,b)
mat.node_tree.nodes.active=color
# Preserve the canonical head outline; model paired muzzle pads and the
# orbital, brow and chin planes directly into the original head surface.
head=oldobj[1];md=head.data
trace=json.loads((paint/(who+'-trace.json')).read_text())
for v in md.vertices:
 p=v.co;X=cx+p.x*S;Y=floor-p.z*S;front=sm(-.02,.56,-p.y)
 def ga(x,y,rx,ry):return math.exp(-((X-x)/rx)**2-((Y-y)/ry)**2)
 my=319 if rem else 307;eyeY=284 if rem else 274
 puff=sum(.056*ga(cx+s*24,my,26,16) for s in (-1,1))+.027*ga(cx,my-24,17,19)+.022*ga(cx,my+28,32,16)
 orbital=sum(.025*ga(c,eyeY,22,15) for c in ([202,342]if rem else [201,347]))
 cheeks=sum(.025*ga(cx+s*106,my+4,28,27)+.016*ga(cx+s*65,227,20,12) for s in (-1,1))
 p.y+=front*(orbital-puff-cheeks+.008*ga(cx,my-4,4.5,10))
 # Relax the previous horizontal striations near the side of the head.
 if 1.30<p.z<2.11 and abs(p.x)>.69:
  az=math.atan2(-p.y,abs(p.x));sy=Y-(6 if rem else 0);oldWave=0
  for yy,l,at in [(232,4.5,.13),(269,5.2,-.09),(306,4.6,.11),(337,3.6,-.10)]:
   along=az-at;oldWave+=l*math.exp(-1.7*((sy-yy-26*along)/12)**2-1.7*(along/.34)**2)
  p.x-=math.copysign(.75*oldWave/S,p.x);p.z+=.26*oldWave/S
md.update();base_tree=BVHTree.FromPolygons([v.co.copy()for v in md.vertices],[tuple(f.vertices)for f in md.polygons])
def surface(x,z):
 hit=base_tree.ray_cast(V((x,-4,z)),V((0,1,0)),6)[0]
 if hit is None:raise ValueError(('No facial surface',x,z))
 return hit.y
def fp(x,y,d=0):
 xx=(x-cx)/S;zz=(floor-y)/S;return V((xx,surface(xx,zz)-d,zz))
def art(p):return cx+p.x*S,floor-p.z*S
F=Surface();verts=[v.co.copy()for v in md.vertices]
# Remove an actual front patch: a welded ring of quads becomes the lip,
# throat and sculpted tongue floor. There is no dark oval resting on fur.
mx=268.5 if rem else 273;sy=313.3 if rem else 299.5;my=325.8 if rem else 304
GRID=96
rows0=[i for i in range(len(verts)//GRID) if i*GRID+GRID-1<len(verts)-2];rowY=lambda j:art(verts[j*GRID])[1]
top=min(rows0,key=lambda j:abs(rowY(j)-(my-27)));bottom=min(rows0,key=lambda j:abs(rowY(j)-(my+35)));K=5
assert top<bottom
vert=lambda j,k:j*GRID+k%GRID
topRail=[vert(top,k) for k in range(-K,K+1)];rightRail=[vert(j,K)for j in range(top,bottom+1)]
bottomRail=[vert(bottom,k)for k in range(K,-K-1,-1)];leftRail=[vert(j,-K)for j in range(bottom,top-1,-1)]
rails=[topRail,rightRail,bottomRail,leftRail];patch={vert(j,k)for j in range(top,bottom+1) for k in range(-K,K+1)}
drop={f.index for f in md.polygons if all(i in patch for i in f.vertices)}
assert len(drop)==(bottom-top)*2*K,(len(drop),top,bottom)
crest=min(rows0,key=lambda j:abs(rowY(j)-151))
cutTop={f.index for f in md.polygons if all(i//GRID<=crest or i==len(verts)-2 for i in f.vertices)}
drop.update(cutTop)
keep={i for f in md.polygons if f.index not in drop for i in f.vertices};ids={}
def headTargets(p):
 X,Y=art(p);front=sm(.10,.55,-p.y);near=sum(math.exp(-((X-c)/25)**2-((Y-227)/17)**2)for c in ([213,330] if rem else [211,338]))
 blush=sum(math.exp(-((X-c)/30)**2-((Y-(325 if rem else 317))/24)**2)for c in (cx-99,cx+99))
 return {'BrowUp':p+V((0,-.004*near,.041*near))*front,'Smile':p+V((math.copysign(.008,p.x),-.010,.014))*blush*front}
for i in sorted(keep):p=verts[i];ids[i]=F.v(p,'head','coat',headTargets(p))
for f in md.polygons:
 if f.index in drop:continue
 us=[]
 for vi,li in zip(f.vertices,f.loop_indices):
  k,u,v=classify(md.uv_layers.active.data[li].uv);us.append(uv('face',u,v) if k=='face' else furUV(verts[vi]))
 F.face([ids[i]for i in f.vertices],us)
# Reconstruct one continuous crown. An X-directed quad grid captures the
# master tufts without burying four little overlapping spheres in the scalp.
cFront=[vert(crest,j) for j in range(-24,25)]
cBack=[vert(crest,48-j) for j in range(-24,25)]
NXc=104;NYc=24
def railpoint(rail,q):
 p=q*(len(rail)-1);i=min(int(p),len(rail)-2);return verts[rail[i]].lerp(verts[rail[i+1]],p-i)
def crowntag(p):return uv('fur',.5+p.x*.29,.54+p.y*.31)
def cface(vs):
 unique=list(dict.fromkeys(vs))
 if len(unique)>=3:F.face(unique,[crowntag(F.p[i]) for i in unique])
def ziprail(coarse,fine):
 i=h=0
 while i<len(coarse)-1 or h<len(fine)-1:
  u=(i+1)/(len(coarse)-1) if i+1<len(coarse) else 2;v=(h+1)/(len(fine)-1) if h+1<len(fine) else 2
  if abs(u-v)<1e-8:cface([coarse[i],coarse[i+1],fine[h+1],fine[h]]);i+=1;h+=1
  elif u<v:cface([coarse[i],coarse[i+1],fine[h]]);i+=1
  else:cface([coarse[i],fine[h+1],fine[h]]);h+=1
crows=[]
for j in range(1,NYc):
 line=[ids[cFront[0]]];v=.5-.5*math.cos(PI*j/NYc)
 for i in range(1,NXc):
  q=i/NXc;a=railpoint(cFront,q);b=railpoint(cBack,q);pos=a.lerp(b,v);xx=pos.x;yy=pos.y
  hit=base_tree.ray_cast(V((xx,yy,3.3)),V((0,0,-1)))[0]
  if hit is not None:pos.z=max(pos.z,hit.z)
  peak=base_tree.ray_cast(V((xx,0.,3.3)),V((0,0,-1)))[0]
  if peak is not None:
   artx=cx+xx*S+yy*14;goal=(floor-np.interp(artx,np.arange(1000),trace['top']))/S
   w=sm(184,211,artx)*(1-sm(326 if rem else 338,341 if rem else 358,artx))*math.exp(-((yy+.015)/.36)**2)*math.sin(PI*j/NYc)**1.4
   pos.z+=max(-.065,min(.160,goal-peak.z))*w
  line.append(F.v(pos,'head','crown'))
 line.append(ids[cFront[-1]])
 if crows:
  for k in range(NXc):cface([crows[-1][k],crows[-1][k+1],line[k+1],line[k]])
 crows.append(line)
ziprail([ids[i] for i in cFront],crows[0]);ziprail([ids[i]for i in cBack],crows[-1])
# Four structured rails around the mouth. Fine lip loops meet coarse facial
# loops at the stationary outer cheek, where transition triangles are harmless.
def mouth(q,vertical,mode):
 q=max(-1,min(1,q));a=min(.947,abs(q));span=math.sqrt(max(0.,1-a*a))
 width=(24.2 if rem else 22.9)*(1.083 if mode=='Smile' else .760 if mode=='MouthRound' else 1.)
 h=sy+5.35*math.sin(PI*a)**1.44-.45*(1-a)
 if mode=='Smile':h-=3.45*a*a+.83
 if mode=='MouthRound':h=sy+2.2-2.5*span
 top=h-2.0*span;baseline=h+2.8*span
 peak=(29.8 if rem else 0)+(12 if rem else 23.0) * (mode=='JawOpen')
 if mode=='MouthRound':peak=27.7 if rem else 19.0
 scale=.78 if mode!='MouthRound' else .96
 inner=1-sm(.24,scale,a)
 low=baseline if not peak else baseline+(sy+peak-4.9*(a/.55)**2-baseline)*inner
 return mx+width*q,top+(low-top)*vertical
NX=40;NY=8;bounds=[];coords=[];rail_sizes=[NX,NY,NX,NY]
for sideIndex,(rail,num) in enumerate(zip(rails,rail_sizes)):
 for i in range(num):
  t=i/num;s=t*(len(rail)-1);j=min(len(rail)-2,int(s));p=verts[rail[j]].lerp(verts[rail[j+1]],s-j);bounds.append(p)
  if sideIndex==0:q=(-1+2*t)*.947;v=0
  elif sideIndex==2:q=(1-2*t)*.947;v=1
  else:q=(1 if sideIndex==1 else -1)*(.947+.053*math.sin(PI*t));v=t if sideIndex==1 else 1-t
  coords.append((q,v))
N=len(coords)
def ringpoint(j,k,mode):
 q,v=coords[k];x,y=mouth(q,v,mode)
 if j<=4:
  outer=bounds[k];X,Y=art(outer);blend=[.16,.42,.68,.84,.932][j]
  xx=X*(1-blend)+x*blend;width=mouth(1,.5,mode)[0]-mx
  # Evaluate the lip height *at this column's actual x*, so even a wide
  # smile cannot fold its upper cheek underneath the commissure.
  qAtX=((1-blend)*(X-mx)+blend*(mouth(q,v,None)[0]-mx))/(mouth(1,.5,None)[0]-mx)
  yy=mouth(qAtX,v,mode)[1]
  return fp(xx,Y*(1-blend)+yy*blend,(.002+.005*(1-v))*math.sin(blend*PI))
 depth=[.001,-.009,-.026][j-5]
 return fp(x,y,depth)
def innertag(j,k):
 q,v=coords[k];return uv('mouth',.5+.5*q,v)
for j in range(8):
 row=[];us=[]
 for k in range(N):
  p=ringpoint(j,k,None);targets={n:ringpoint(j,k,n) for n in ('Smile','JawOpen','MouthRound')}
  if j<5:targets['Smile']+=(headTargets(bounds[k])['Smile']-bounds[k])*(1-[.16,.42,.68,.84,.932][j])
  row.append(F.v(p,'head','lip rolls' if j<7 else 'oral cavity',targets));us.append(pointuv(p))
 if j==0:
  offset=0
  for coarse,num in zip(rails,rail_sizes):
   fine=[row[(offset+j)%N]for j in range(num+1)];offset+=num;outer=[ids[i] for i in coarse];i=h=0
   while i<len(outer)-1 or h<num:
    A1=(i+1)/(len(outer)-1) if i+1<len(outer) else 2;B1=(h+1)/num if h<num else 2
    if abs(A1-B1)<1e-8:poly=[outer[i],outer[i+1],fine[h+1],fine[h]];i+=1;h+=1
    elif A1<B1:poly=[outer[i],outer[i+1],fine[h]];i+=1
    else:poly=[outer[i],fine[h+1],fine[h]];h+=1
    F.face(poly,[pointuv(F.p[i]) for i in poly])
 elif j<5:F.bridge(prevRow,row,[pointuv(F.p[i])for i in prevRow],us)
 elif j==5:F.bridge(prevRow,row,[uv('lipedge',.5,.02)]*N,[uv('lipedge',.5,.97 if v<.5 else .79)for q,v in coords])
 elif j==6:F.bridge(prevRow,row,[uv('ink')]*N,[uv('lip')]*N)
 else:F.bridge(prevRow,row,[innertag(j-1,k)for k in range(N)],[innertag(j,k)for k in range(N)])
 prevRow=row
# The back of the mouth is a transversely ruled quad sheet. Upper lip,
# lower lip and corners share its perimeter in the same order. No radial
# fan is squeezed into the thin ends of a closed smile.
def floorPt(q,v,mode):
 x,y=mouth(q,v,mode);shelf=sm(.39,.76,v)*(1-sm(.62,.95,abs(q)));middle=math.sin(PI*v)*(1-abs(q)**3)
 d=-.026-.046*middle+.035*shelf*middle-.0035*math.exp(-(q/.082)**2)*shelf*middle
 return fp(x,y,d)
grid=[]
for j in range(NY+1):
 v=j/NY;line=[]
 for i in range(NX+1):
  q=(-1+2*i/NX)*(.947+.053*math.sin(PI*v))
  if j==0:index=prevRow[i]
  elif j==NY:index=prevRow[(NX+NY+NX-i)%N]
  elif i==0:index=prevRow[(N-j)%N]
  elif i==NX:index=prevRow[NX+j]
  else:index=F.v(floorPt(q,v,None),'head','oral cavity',{k:floorPt(q,v,k)for k in ('Smile','JawOpen','MouthRound')})
  line.append(index)
 if grid:
  for i in range(NX):
   vs=[grid[-1][i],grid[-1][i+1],line[i+1],line[i]];ijs=[(i,j-1),(i+1,j-1),(i+1,j),(i,j)]
   F.face(vs,[uv('mouth',.5+.5*(-1+2*a/NX)*(.947+.053*math.sin(PI*b/NY)),b/NY)for a,b in ijs])
 grid.append(line)

def disk(evaluate,material,region,n=52,levels=(1,.967,.87,.74,.57,.39,.21,.07),init=None):
 """A shallow closed relief sunk into its host; never an unsupported whisker card."""
 rows=[];tags=[]
 for r in levels:
  row=[];us=[]
  for k in range(n):
   a=Tau*k/n;q=r*math.cos(a);v=r*math.sin(a);p,m=evaluate(q,v,r)
   row.append(F.v(p,'head',region,m));us.append(material(q,v))
  if rows:F.bridge(rows[-1],row,tags[-1],us)
  rows.append(row);tags.append(us)
 p,m=evaluate(0.,0.,0.);F.cap(rows[-1],p,'head',region,tags[-1],material(0,0),m)
 # Back cap follows the moving feature in every morph, buried into the head.
 bp=p+V((0,.125,0));F.cap(rows[0],bp,'head',region,tags[0],material(0,0),{k:v+V((0,.125,0)) for k,v in m.items()})

def nose(q,v,r):
 center=268 if rem else 273;ny=300 if rem else 285
 x=center+q*(13.35 if rem else 13.75)*(1-.29*v);y=ny+v*7.95-.52*(1-r)
 dep=.005+.051*(max(0.,1-r*r))**.68+.010*math.exp(-(q/.31)**2-((v+.25)/.61)**2)
 for sign in (-1,1):
  xx=q-sign*.65;yy=v-.29+sign*.32*xx
  dep-=.007*math.exp(-(xx/.15)**2-(yy/.086)**2)
  dep+=.005*math.exp(-((xx-sign*.15)/.19)**2-((v+.015)/.22)**2)
 return fp(x,y,dep-.007 if r>.999 else dep),{}
disk(nose,lambda q,v:uv('nose',q*.5+.5,v*.5+.5),'nose leather',64,tuple(np.linspace(1,.035,17)))

def eyelid_strip(xp,sign,side,upper):
 cols=47;Nrow=8;offset=0 if upper else 1
 qs=[math.sin(-1.55+3.1*j/(cols-1))for j in range(cols)]
 def sample(q,j,closed):
  span=math.sqrt(max(.00001,1-q*q));e0=(-.91 if upper else .974)*span;e1=(.192 if upper else .15)*span
  edge=e1 if closed else e0;root=(-1.15 if upper else 1.093)*span;sd=-1 if upper else 1
  roll=edge+sd*.091*span
  vv=[root,root*.72+roll*.28,root*.47+roll*.53,root*.23+roll*.77,roll,edge+sd*.057*span,edge+sd*.022*span,edge][j]
  rr=q*q+vv*vv
  dep=.004+(.024 if closed else .050)*max(0,1-rr)**.80
  bulge=(.0065 if upper else .0026)*math.sin(PI*j/7)*span
  if j==0:dep=-.002
  else:dep+=bulge+.0028*span
  if closed:
   # At full closure the globe is already recessed. Let the two lids settle
   # back onto the local fur plane; retain only a tiny roll along the lashes.
   dep=(-.0025 if j==0 else .00065+.0029*math.sin(PI*j/9)*span+.0006*span)
  x=xp+q*23.65;y=284+vv*25.2-sign*1.65*q
  return fp(x,y,dep),x,y
 g=[];back=[];skinu=[];tkey='Blink.'+side
 for j in range(Nrow):
  row=[];rb=[];coluv=[]
  for q in qs:
   p,_,_=sample(q,j,False);pc,_,_=sample(q,j,True);coluv.append(pointuv(pc));smile=V((sign*.003,0,.006*(1-q*q)))
   row.append(F.v(p,'head','upper eyelid' if upper else 'lower eyelid',{tkey:pc,'Smile':p+smile}))
   d=V((0,.012,0));rb.append(F.v(p+d,'head','eyelid lining',{tkey:pc+d,'Smile':p+d+smile}))
  g.append(row);back.append(rb);skinu.append(coluv)
 def tag(j,k):
  p=F.p[g[j][k]];q=qs[k]
  if j<=5:return skinu[j][k]
  return uv('lid',q*.5+.5,.78 if upper else .29)
 for j in range(Nrow-1):
  for i in range(cols-1):
   corners=[(j,i),(j,i+1),(j+1,i+1),(j+1,i)]
   if j>=5:us=[uv('lid',qs[k]*.5+.5,.22+(a-5)*(.36 if upper else .175)) for a,k in corners]
   else:us=[skinu[a][k] for a,k in corners]
   F.face([g[a][k]for a,k in corners],us);F.face([back[a][k]for a,k in corners],[uv('ink')]*4)
 edge=[(0,i)for i in range(cols)]+[(j,cols-1)for j in range(1,Nrow)]+[(Nrow-1,i)for i in range(cols-2,-1,-1)]+[(j,0)for j in range(Nrow-2,0,-1)]
 for i,(j,k) in enumerate(edge):
  a,b=edge[(i+1)%len(edge)];F.face([g[j][k],g[a][b],back[a][b],back[j][k]],[tag(j,k)]*4)
 return lambda q,closed:sample(q,7,closed)

def lash(xp,sg,side,sample,start,reach,lift,radius):
 q=sg*start;key='Blink.'+side
 def curve(t,closed):
  ap,x,y=sample(q,closed);s=math.sin(t*PI/2)
  xx=x+sg*(reach*t+.80*s);yy=y-lift*t*t+(1 if closed else -.65)*s
  rootD=surface(ap.x,ap.z)-ap.y
  return fp(xx,yy,rootD*(1-.68*t)+.006*s)
 def vertex(t,a,closed):
  p=curve(t,closed);d=(curve(min(1,t+.004),closed)-curve(max(0,t-.004),closed)).normalized()
  width=d.cross(V((0,1,0))).normalized();norm=width.cross(d).normalized()
  rad=radius/S*(.82+.18*math.sin(PI*t))*(1-t**1.4)+.00037
  return p+rad*(width*math.cos(a)+norm*.50*math.sin(a))
 prev=[];us=[uv('ink')]*10
 for j in range(15):
  t=j/14;row=[]
  for k in range(10):
   a=Tau*k/10;p=vertex(t,a,False);pc=vertex(t,a,True);row.append(F.v(p,'head','tapered lashes',{key:pc,'Smile':p+V((sg*.003,0,.006*(1-q*q)))}))
  if prev:F.bridge(prev,row,us,us)
  else:F.cap(row,curve(t,False),'head','lash root',us,uv('ink'),{key:curve(t,True)})
  prev=row
 F.cap(prev,curve(1,False),'head','lash tip',us,uv('ink'),{key:curve(1,True)})
if rem:
 for xp,sg,side in [(202,-1,'L'),(342,1,'R')]:
  bkey='Blink.'+side
  def eye(q,v,r):
   x=xp+q*23.65;y=284+v*25.2-sg*1.65*q;dep=-.001+.052*max(0,1-r*r)**.8
   p=fp(x,y,dep);return p,{bkey:p+V((0,.089,0)),'Smile':p+V((sg*.003,0,.006*(1-q*q)))}
  disk(eye,lambda q,v:uv('iris',.5+q*.5*(1 if sg>0 else -1),.5+v*.5),'corneal dome',64,(1,.977,.94,.87,.76,.63,.47,.31,.15,.046))
  roots=eyelid_strip(xp,sg,side,True);eyelid_strip(xp,sg,side,False)
  for pars in [(.633,5.5,9.2,2.25),(.797,8.9,8.1,2.05),(.928,10.3,5.3,1.80)]:lash(xp,sg,side,roots,*pars)
else:
 for xp,sg,side in [(201,-1,'L'),(347,1,'R')]:
  def sleepy(q,v,r):
   x=xp+math.copysign(abs(q)**.695,q)*26.6
   yc=274-1.5*(1-q*q)+sg*q*1.65
   width=7.35*(1-.08*abs(q));v=math.copysign(abs(v)**.62,v)
   y=yc+v*width;dp=-.001+.023*(1-r*r)**.66
   p=fp(x,y,dp)
   return p,{'Blink.'+side:fp(x,yc+v*width*.41-1.7*q*q,dp*.67),'Smile':fp(x,y-2.4*abs(q)**1.5-1.2,dp),'BrowUp':fp(x,y-.86,dp)}
  disk(sleepy,lambda q,v:uv('lid',.5+q*.49,.74+v*.22),'sleepy lash line',56)
# Preserve the head's original object name/pivot/rig; expression parts become
# selectable face sets on a single keyed head. Delete only the v2 working copy's old expression.
old_name=head.name;bpy.data.objects.remove(head,do_unlink=True);bpy.data.objects.remove(oldobj[4],do_unlink=True)
H=F.finish(old_name,mat,rig);H['facial_controls']='Independent lids, smile, open, rounded vowel, brow lift'
assert set(key_names)==set(F.delta),set(F.delta)
# The editable torso, tail, auricles and ribbon keep the v1 armature and animations.
# Remap every polygon, including base material swatches, into one shared PBR material.
padmap={};padtri={}
for ii in (2,3,5,6,7):
 if ii not in oldobj:continue
 ob=oldobj[ii];me=ob.data;lay=me.uv_layers.active.data
 if ii==5:
  me.calc_loop_triangles()
  for f in me.loop_triangles:
   origin=[classify(lay[li].uv)for li in f.loops];tile=origin[0][0]
   if tile not in ('palm','sole') or any(x[0]!=tile for x in origin):continue
   ix=list(f.vertices);sg='R' if sum(me.vertices[i].co.x for i in ix)>0 else 'L'
   co=np.array([p[1:]for p in origin]);m2=np.array([co[1]-co[0],co[2]-co[0]]).T
   if abs(np.linalg.det(m2))>1e-10:padtri.setdefault((tile,sg),[]).append((co,ix,np.linalg.inv(m2)))
 # Sculpt the ear's soft inner fold directly in its cupped, medium-depth shell.
 if ii==3:
  vtag={}
  for lo in me.loops:
   tile,u,v=classify(lay[lo.index].uv)
   if tile=='ear':vtag[lo.vertex_index]=(u,v)
  for i,(u,v) in vtag.items():
   p=me.vertices[i].co
   d=.034*math.exp(-((u-.42-.18*v)/.18)**2-((v-.48)/.34)**2)-.014*math.exp(-((u-.27-.13*v)/.08)**2-((v-.57)/.31)**2)
   p.y+=d
 # True cloth pleats change cross-section. A thin edge surrounds their convex
 # outer faces while the knot compresses the wings in the middle.
 bowInfo={}
 if ii==6:
  ang=math.radians(-24);ax=V((math.cos(ang),0,math.sin(ang)));up=V((-math.sin(ang),0,math.cos(ang)));knot=V(((379-cx)/S,0,(floor-162)/S))
  for f in me.polygons:
   for i,li in zip(f.vertices,f.loop_indices):
    k,_,_=classify(lay[li].uv)
    if k.startswith('ribbon'):bowInfo[i]=k
  for vtx in me.vertices:
   p=vtx.co;delta=p-knot;u=delta.dot(ax);v=delta.dot(up);kind=bowInfo.get(vtx.index,'ribbon');sg=1 if u>=0 else -1
   if kind=='ribbon_light':
    p.y+=.007*math.exp(-((u-.045-.10*v)/.013)**2)*sm(-.79,-.15,-vtx.normal.y)
   else:
    t=min(1,abs(u)/(.414 if u<0 else .393));width=np.interp(t,[0,.15,.32,.55,.72,.84,.93,1],[.043,.085,.132,.18,.203,.20,.162,.018]);sy0=v/max(.035,width);front=sm(-.12,.8,-vtx.normal.y)
    fold=(.026*math.exp(-((sy0-.22+.43*t)/(.11+.08*t))**2)-.014*math.exp(-((sy0+.32-.22*t)/.19)**2))*math.exp(-((t-.33)/.34)**2)
    p.y+=front*fold;p.z+=sg*.007*math.sin(t*PI)*math.exp(-(sy0/.61)**2)
 for f in me.polygons:
  labs=[classify(lay[i].uv)for i in f.loop_indices]
  us=[]
  for li,(tile,u,v) in zip(f.loop_indices,labs):
   p=me.vertices[me.loops[li].vertex_index].co
   if ii==6:
    delta=p-knot;localx=delta.dot(ax);localz=delta.dot(up)
    if tile=='ribbon_light':t=uv('knot',localx/.21+.5,localz/.24+.5)
    else:
     frac=min(1,abs(localx)/(.414 if localx<0 else .393));width=np.interp(frac,[0,.15,.32,.55,.72,.84,.93,1],[.043,.085,.132,.18,.203,.20,.162,.018]);t=uv('ribbon',frac,.5-localz/max(.04,2*width))
   elif tile=='coat':t=furUV(p)
   elif tile=='earback':t=uv('earback',(.55+p.x*.3)%1,.55-(p.z-2.32))
   else:t=uv(tile,u,v)
   us.append(t)
  for i,u0 in zip(f.loop_indices,us):lay[i].uv=u0
 me.materials[0]=mat;me.update()
# Forepaw and sole beans: fit a bevelled cushion to the rest surface in UV
# space, barycentrically transferring the actual limb binding to each vertex.
beans=Surface()
def touch(tile,side,u,v):
 key=(tile,side)
 if key not in padmap:
  pack=padtri[key];padmap[key]=(np.array([row[0][0] for row in pack]),np.array([row[2] for row in pack]),[row[1]for row in pack])
 origins,invs,indices=padmap[key];values=np.einsum('nij,nj->ni',invs,np.array([u,v])-origins);aa=1-values.sum(axis=1);weights2=np.column_stack((aa,values))
 hit=int(np.argmax(weights2.min(axis=1)));best=indices[hit],np.maximum(weights2[hit],0)
 ix,b=best;b=b/sum(b);m=coat.data;p=sum((m.vertices[i].co*float(t) for i,t in zip(ix,b)),V());n=sum((m.vertices[i].normal*float(t) for i,t in zip(ix,b)),V()).normalized()
 weights={}
 for i,t in zip(ix,b):
  for group in m.vertices[i].groups:
   name=coat.vertex_groups[group.group].name;weights[name]=weights.get(name,0)+float(t)*group.weight
 weights={k:v for k,v in sorted(weights.items(),key=lambda it:-it[1])[:4] if v>1e-8};total=sum(weights.values())
 return p,n,{k:v/total for k,v in weights.items()}
for tile,defs in [('palm',[(.389,.751,.052,.056),(.329,.839,.022,.023),(.390,.86,.025,.026),(.449,.841,.022,.023)]),('sole',[(.5,.56,.154,.116),(.322,.36,.049,.050),(.5,.315,.053,.052),(.679,.36,.048,.050)])]:
 for side in ('L','R'):
  for digit,(cx0,cy0,rx,ry) in enumerate(defs):
   prev=[];prevUV=[];label=tile+'.'+side+'.'+str(digit)
   def bean(q,v,r,depth):
    y=v if digit else v-.12*math.exp(-(q/.30)**2)*(1-v*.65)
    pt,n,w=touch(tile,side,cx0+q*rx*(1-.10*v if not digit else 1),cy0+y*ry)
    pt+=n*depth
    if tile=='sole':pt.z=max(.0017,pt.z)
    return pt,w
   for rad,d in [(1,-.0023),(.965,.0005),(.83,.005),(.54,.009),(.25,.0115)]:
    row=[];us=[]
    for j in range(24):
     a=j*Tau/24;q,v=rad*math.cos(a),rad*math.sin(a);p,w=bean(q,v,rad,d*(1 if not digit else .65));row.append(beans.v(p,w,label));us.append(uv('pad',q*.5+.5,v*.5+.5))
    if prev:beans.bridge(prev,row,prevUV,us)
    else:
     p,w=bean(0,0,0,-.004);beans.cap(row,p,w,label,us,uv('pad'))
    prev=row;prevUV=us
   p,w=bean(0,0,0,.012 if not digit else .008);beans.cap(prev,p,w,label,prevUV,uv('pad'))
beans.finish('08 • Palm and sole cushions',mat,rig)

# The forelock grows in swept, overlapping leaf-shaped clumps. Broad roots
# disappear inside the scalp; the tips follow the distinct silhouettes of each MASTER.
bpy.data.objects.remove(oldobj[2],do_unlink=True)
# Assign facial channels to a KEY slot of the existing armature actions.
# The blend thus has independent, directly keyable controls and the GLB can
# play the exact same 9 clips with expressions in its standard weights channel.
sk=H.data.shape_keys;ka=sk.animation_data_create();actions={a.name:a for a in bpy.data.actions if a.name.startswith(who)}
assert len(actions)==9
perform={}
for full,a in actions.items():
 kind=full[len(who):];end=int(a.frame_range[1]);slot=a.slots.new('KEY',who+' face');ka.action=a;ka.action_slot=slot
 # Frames are authored at 100 fps. Shape playback is optional for dialogue;
 # there is no procedural dependency, driver, plugin, or retarget at runtime.
 if kind=='Idle':winks=[(.625,.098)] if rem else [(.61,.125)]
 elif kind=='Wave':winks=[(.22,.130)]
 elif kind=='Dance':winks=[(.42,.14)]
 elif kind in ('Sit','SitDown','StandUp'):winks=[(.66,.128)]
 else:winks=[]
 frames=sorted(set([0,end,*range(0,end+1,2) ]));saved=[]
 for f in frames:
  t=f/end;env=sm(.02,.32,t)*(1-sm(.70,.98,t))
  vals={}
  for side,delay in [('L',0),('R',.006 if rem else .003)]:
   value=0
   for center,length in winks:
    u=(t-center-delay)/length
    if 0<=u<.32:value=max(value,sm(0,.32,u))
    elif .32<=u<.49:value=1.
    elif .49<=u<=1:value=max(value,1-sm(.49,1,u))
   vals['Blink.'+side]=value
  vals['Smile']=(.52 if kind=='Wave' else .43 if kind=='Dance' else .16 if kind=='Sit' else 0)*env
  vals['JawOpen']=(.15 if kind=='Jump' else .12 if kind=='Dance' else 0)*env
  vals['BrowUp']=(.43 if kind=='Wave' else .29 if kind=='Jump' else .19 if kind=='Dance' else .08 if kind=='Idle' else 0)*env
  vals['MouthRound']=.16*env if kind=='Jump' else 0
  for n,value in vals.items():
   key=sk.key_blocks[n];key.value=value;key.keyframe_insert(data_path='value',frame=f,group='Facial performance')
  saved.append([f/100,[vals[k.name] for k in list(sk.key_blocks)[1:]]])
 perform[full]=saved
 bag=a.layers[0].strips[0].channelbag(slot)
 for fc in bag.fcurves:
  for k in fc.keyframe_points:k.interpolation='LINEAR'
rig.animation_data.action=actions[who+'Idle'];ka.action=actions[who+'Idle'];ka.action_slot=next(s for s in ka.action.slots if s.target_id_type=='KEY');sc.frame_set(0)
rig['publication']='Portrait v2 • same rig, independently editable face controls';rig['source_v1_sha256']=srcsha
bpy.ops.object.select_all(action='DESELECT');bpy.context.view_layer.objects.active=H
# Keep only the new maps in the native save; the v1 source remains untouched.
for material in list(bpy.data.materials):
 if material.users==0:bpy.data.materials.remove(material)
for im in list(bpy.data.images):
 if im.users==0 and im.packed_file:bpy.data.images.remove(im)
bpy.ops.wm.save_as_mainfile(filepath=str(out/(who+'.blend')))
# Combine only the static-keyless coat parts for the game. Keeping the face
# separate avoids morph targets on the torso, legs, tail, or ribbon.
from export_runtime import export_rig
export_rig(out,rig,H,coat)
report={'character':who,'sourceV1':srcsha,'morphs':[k.name for k in list(sk.key_blocks)[1:]],'mouthRimVertices':N,'nativeBlendSHA256':hashlib.sha256((out/(who+'.blend')).read_bytes()).hexdigest(),'glbSHA256':hashlib.sha256((out/(who+'.glb')).read_bytes()).hexdigest(),'actions':list(actions),'faceStatistics':{k:len(v) for k,v in F.delta.items()}}
(out/(who+'-detail.json')).write_text(json.dumps(report,indent=2));(out/(who+'-performance.json')).write_text(json.dumps(perform,separators=(',',':')))
print('PORTRAIT',report)

"""v2 portrait paint: a shared base-colour atlas, linear roughness/metalness
atlas and restrained tangent-normal detail. Input: v1 paint dir, name, new dir.
Requires Pillow and NumPy; no runtime/game dependency.
"""
from pathlib import Path
import sys,json,math
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
name,source,dest=sys.argv[1:4];source=Path(source);dst=Path(dest);dst.mkdir(parents=True,exist_ok=True)
old=json.loads((source/(name+'-atlas.json')).read_text());assert name==old['name'];rem=name=='Remi'
N=2048;canvas=Image.new('RGB',(N,N));orm=Image.new('RGB',(N,N),(255,207,0));nrm=Image.new('RGB',(N,N),(128,128,255));rng=np.random.default_rng(20261118)
rect={'face':[8,8,1272,756],'ear':[1288,8,1660,390],'belly':[1676,8,2040,425],
      'iris':[1288,407,1660,756],'nose':[1676,440,2040,756],'fur':[8,774,1016,1148],
      'palm':[1032,774,2040,1148],'foot':[8,1163,960,1469],'tail':[975,1163,2040,1469],
      'sole':[8,1485,407,1832],'ribbon':[422,1485,1015,1832],'mouth':[1032,1485,1378,1832],
      'lid':[1393,1485,1655,1832],'lipedge':[1672,1485,2040,1832],'pad':[8,1845,405,2037],
      'knot':[422,1845,835,2037],'earback':[850,1845,1199,2037]}
pal={'coat':(245,125,41) if rem else (245,124,44),'ivory':(255,239,212),'paw':(108,54,31),'dark':(126,63,33),'ink':(53,24,16),'eye':(46,22,18),'nose':(69,35,26),'pad':(240,159,110),'lip':(96,48,35),'white':(255,248,228),'ear':(103,55,33),'mouth':(86,35,36),'tongue':(246,131,120),'ribbon':(244,90,86),'ribbon_shadow':(174,54,54),'ribbon_light':(255,114,104)}
def ss(a,b,x):
 t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
def mix(a,b,t):return np.asarray(a)+(np.asarray(b)-np.asarray(a))*np.asarray(t)[...,None]
def noise(w,h,coarse):
 im=Image.fromarray(rng.integers(0,255,(max(3,int(h/coarse)),max(3,int(w/coarse))),dtype=np.uint8)).resize((w,h),Image.Resampling.BICUBIC)
 return np.asarray(im,dtype=np.float32)/127.5-1
def ellipse(x,y,cx,cy,rx,ry,slope=0,soft=.025):
 a=x-cx;b=y-cy;q=np.sqrt(((a+slope*b)/rx)**2+((b-slope*a)/ry)**2);return 1-ss(1-soft,1+soft,q)
def curve_mask(pts,x,y,w,h,box,mirror=False):
 # Cubic segments in reference-sheet coordinates; no binary edge extraction.
 xx,yy,XX,YY=box;im=Image.new('L',(w*2,h*2));pts=np.array(pts,float);poly=[]
 start=pts[0]
 for i in range(1,len(pts),3):
  a,b,c=pts[i:i+3]
  for t in np.linspace(0,1,20,endpoint=False):
   q=(1-t)**3*start+3*(1-t)**2*t*a+3*(1-t)*t*t*b+t**3*c
   px,py=q
   if rem:px+=6.3;py+=5.2
   if mirror:px=2*(275 if rem else 273)-px
   poly.append(((px-xx)/(XX-xx)*w*2,(py-yy)/(YY-yy)*h*2))
  start=c
 ImageDraw.Draw(im).polygon(poly,fill=255);im=im.resize((w,h),Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(.40))
 return np.asarray(im,dtype=np.float32)/255
cheek=[(171,282),(161,270),(148,266),(139,270),(134,270),(130,272),(125,273),(127,273),(127,273),(129,273),(108,282),(99,299),(98,317),(95,331),(101,343),(106,348),(105,344),(105,343),(105,341),(112,356),(127,363),(144,366),(139,362),(139,361),(139,360),(152,368),(180,371),(203,370),(177,364),(162,353),(156,340),(149,321),(150,303),(159,290),(162,286),(166,283),(171,282)]
def gutter(dst,im,R):
 x,y,X,Y=R;dst.paste(im,(x,y))
 for pos,box,sz in [((x-5,y),(0,0,1,im.height),(5,im.height)),((X,y),(im.width-1,0,im.width,im.height),(5,im.height)),((x,y-5),(0,0,im.width,1),(im.width,5)),((x,Y),(0,im.height-1,im.width,im.height),(im.width,5))]:dst.paste(im.crop(box).resize(sz),pos)
ref=Image.open(source/(name+'-atlas.png')).convert('RGB')
for k,R in rect.items():
 l,t,L,T=R;w=L-l;h=T-t;v,u=np.mgrid[0:h,0:w].astype('float32');u/=w-1;v/=h-1
 slow=noise(w,h,58);soft=noise(w,h,17);fine=noise(w,h,3.4);base=np.zeros((h,w,3),np.float32)+pal['coat'];rough=np.full((h,w),.81,np.float32);height=np.zeros((h,w),np.float32)
 if k in ('face','fur','belly','ear','earback','palm','foot','tail','sole'):
  relief=.42*fine+.32*soft+.23*slow;rough+=.025*soft+.012*fine
  height+=.078*relief
  if k=='face':
   x=54+437*u;y=83+304*v;c=old['center']
   ivory=np.maximum(curve_mask(cheek,x,y,w,h,old['faceBox']),curve_mask(cheek,x,y,w,h,old['faceBox'],True))
   for lx,ly,rxx,ryy,sl in ([(213,228,17,13,-.42),(330,228,17.4,13,.42)]if rem else [(211,225,18,14.8,-.38),(338,225,18.2,14.8,.38)]):
    ivory=np.maximum(ivory,ellipse(x,y,lx,ly,rxx,ryy,sl,.021))
   Y=328 if rem else 311;zm=(y-Y)/(47 if rem else 43.6);q=((x-c)/(60.7 if rem else 59.7))**2+zm**2
   ivory=np.maximum(ivory,1-ss(.983,1.018,q))
   base=mix(base,pal['ivory'],ivory)
   gold=2.7*np.exp(-((x-c)/135)**2-((y-184)/84)**2)-1.1*ss(255,384,y)
   base+=gold[...,None]*np.array([.25,1.0,.72])
   if rem:
    for bx in (172,371):
     a=ellipse(x,y,bx,323.5,28.1,21.6,0,.09);base=mix(base,(251,116,100),a*.92)
     for j in (-1,0,1):
      dx=x-(bx+10.1*j)-.45*(324-y);st=ellipse(dx,y,0,324+j*.7,1.35,5.8,0,.13)
      base=mix(base,(228,83,73),st*.78)
  elif k=='belly':
   x=175+194*u;y=388+161*v;c=(263 if rem else 266);a=np.arctan2((y-467)/61,(x-c)/63);r=np.sqrt(((x-c)/(56.7 if rem else 63.2))**2+((y-467)/(61 if rem else 62.5))**2)
   edge=.012*np.cos(21*a)+.008*np.sin(35*a+.8);base=mix(base,pal['ivory'],1-ss(.987+edge,1.009+edge,r))
  elif k=='ear':
   # A tapered ivory helix around a softly shaded brown inner cup.
   eb=old['earBox'];x=eb[0]+(eb[2]-eb[0])*u;y=eb[1]+(eb[3]-eb[1])*v
   ear=[(122,98),(98,109),(90,150),(96,191),(96,202),(99,210),(103,219),(110,226),(116,229),(120,229),(129,209),(136,181),(153,164),(136,176),(130,172),(125,164),(129,164),(133,162),(136,159),(127,151),(122,140),(117,128),(110,145),(108,165),(109,180),(102,151),(105,119),(122,98)]
   # Outer pale rim plus thicker inner flame, traced around the dark ear.
   ear=[(119,99),(103,107),(94,127),(93,161),(91,183),(96,209),(105,226),(110,218),(117,206),(124,201),(112,188),(108,170),(111,150),(112,140),(115,131),(117,126),(121,141),(128,151),(136,157),(131,157),(130,159),(126,159),(127,167),(133,170),(140,172),(150,165),(158,159),(169,155),(155,137),(140,112),(119,99)]
   m=curve_mask(ear,x,y,w,h,[eb[0]-(9.7 if rem else 0),eb[1],eb[2]-(9.7 if rem else 0),eb[3]]) if rem else curve_mask(ear,x,y,w,h,eb)
   base=mix(np.array(pal['ear'])+6*(u-.45)[...,None],pal['ivory'],m)
   height+=.10*m;rough+=.03*m
  elif k=='earback':base[:]=pal['ear'];base+=4.5*(1-v)[...,None]
  elif k=='palm':
   ed=.595+.034*np.cos(2*np.pi*(u-.06))+.009*np.sin(8*np.pi*u);edge=ed+.005*np.sin(20*np.pi*u+.7)
   a=ss(edge-.010,edge+.009,v);base=mix(base,pal['paw'],a);rough-=.08*a
   for center in (.708,.818):
    crease=np.exp(-((u-center+.012*np.sin(np.pi*(v-.86)/.12))/.006)**2)*ss(.868,.895,v)*(1-ss(.94,.978,v))
    base=mix(base,(77,39,28),crease*.59);height-=.38*crease
  elif k=='foot':
   z=(1-v)*.59;ed=.223+.033*np.cos(2*np.pi*(u+.25))+.009*np.cos(6*np.pi*u)
   a=1-ss(ed-.006,ed+.015,z);base=mix(base,pal['paw'],a)
   c=.052+.012*np.sin(np.pi*np.minimum(1,z/.17));gro=np.exp(-(np.minimum(abs(u-.75+c),abs(u-.75-c))/.007)**2)*ss(.016,.057,z)*(1-ss(.108,.165,z))
   base=mix(base,(78,38,26),gro*.77);height-=.47*gro;rough-=.06*a
  elif k=='tail':
   f=.004*np.sin(2*np.pi*v)+.002*np.sin(6*np.pi*v+.4);t0=u+f;band=ss(.175,.198,t0)*(1-ss(.366,.389,t0))+ss(.559,.58,t0)*(1-ss(.766,.79,t0));base=mix(base,pal['dark'],band)
   base+=(3*np.sin(np.pi*v)*np.sin(np.pi*u))[...,None]*[.3,.73,.42]
  elif k=='sole':base[:]=pal['paw']
  base+=(1.5*slow+.82*soft+.48*fine)[...,None]*[.81,1,.71]
 elif k=='iris':
  x=2*u-1;y=2*v-1;dist=np.hypot(x,y);a=np.arctan2(y,x);amber=ss(.27,1,v)*(1-.57*ss(.71,1.,dist))
  base=mix((51,25,23),(169,89,39),amber);streak=(np.sin(39*a+dist*8)+.5*np.sin(63*a-dist*13))*.5*ss(.48,.72,dist)*(1-ss(.85,1,dist))
  base+=streak[...,None]*[2.7,1.75,.8];pupil=1-ss(.47,.62,np.hypot(x,(y+.10)*.97));base=mix(base,(39,20,21),pupil)
  base=mix(base,(53,28,24),ss(.864,.995,dist)*.85)
  # Catchlights on the corneal surface do not float above it in profile.
  for X,Y,rx,ry in [(.386,.29,.115,.12),(.721,.60,.039,.042)]:
   a=ellipse(u,v,X,Y,rx,ry,0,.07);base=mix(base,(255,250,230),a*.97)
  rough[:]=.205
 elif k=='nose':
  x=u*2-1;y=v*2-1;top=np.exp(-((x+.14)/.71)**2-((y+.41)/.39)**2)
  base=mix((59,30,25),(105,57,39),top*.74+.14*(1-v));pore=np.maximum(0,fine-.12);base-=pore[...,None]*[2.3,1.6,1]
  rough=.40+.065*fine;height=.11*fine
  for s in (-1,1):
   a=ellipse(x,y,.65*s,.29,.15,.081,s*.32,.30);base=mix(base,(42,24,23),a*.59);height-=.28*a
 elif k=='mouth':
  base=mix((65,30,35),(133,58,55),ss(.09,.95,v))
  tongue=ellipse(u,v,.50,.799,.415,.239,0,.032)*(1-ss(.95,.996,v))
  col=mix((202,86,89),(252,155,140),.35+.6*np.exp(-((v-.70)/.20)**2));base=mix(base,col,tongue*(1 if rem else .77))
  groove=np.exp(-((u-.5)/.018)**2)*ss(.55,.60,v)*(1-ss(.71,.81,v));base=mix(base,(178,75,77),tongue*groove*.27);rough=.62-.14*tongue;height+=.25*tongue-.13*groove
 elif k=='lipedge':
  base=mix(pal['ivory'],(73,34,27),ss(.13,.78,v));rough=.78-.20*ss(.15,.92,v)
 elif k=='lid':
  base=mix((63,34,25),(43,22,18),ss(.08,.78,v));rough[:]=.665
 elif k=='pad':
  x=u*2-1;y=v*2-1;base=mix((194,111,80),(249,173,126),.21+.77*(1-ss(.36,1.,np.hypot(x,y))));rough=.56+.033*soft
  height=.05*fine
 elif k in ('ribbon','knot'):
  x=u;y=2*v-1
  edge=ss(.75,.995,abs(y));fold=np.exp(-((y+.07+.20*x)/(.078+.09*x))**2)*np.exp(-((x-.29)/.31)**2)
  grain=(np.sin(2*np.pi*(v*h*.26+u*4))*.42+np.sin(2*np.pi*u*w*.25)*.18)
  if k=='ribbon':
   base=mix((246,91,87),(255,124,109),(.18+.24*(1-v)+.16*np.sin(np.pi*x)));base=mix(base,(185,60,62),.34*fold+.12*edge);base+=grain[...,None]*1.8
   seam=np.exp(-((abs(y)-.865)/.021)**2)*ss(.12,.43,x)*(1-ss(.84,.98,x))
   base=mix(base,(181,57,62),.22*seam);rough=.49+.052*grain+.06*fold;height=.11*grain-.22*fold+.17*seam
  else:
   base=mix((217,72,74),(255,122,107),.28+.61*np.exp(-((u-.39-.10*y)/.37)**2));rough=.50+.05*grain;height=.08*grain
 def rgb(a):return Image.fromarray(np.clip(a,0,255).astype('uint8'),'RGB')
 tile=rgb(base)
 if k=='face':
  # Short, directional guard hairs around the temples and cheek scallops.
  # Brush them in clusters, leaving the eyes, brow dots and open muzzle clear.
  brush=Image.new('RGBA',(w,h));pen=ImageDraw.Draw(brush)
  for sign in (-1,1):
   for bx,by in [(128,210),(106,248),(97,280),(108,326),(145,350),(155,159)]:
    for _ in range(15):
     xx=bx+rng.normal(0,5.5);yy=by+rng.normal(0,5)
     if sign>0:xx=2*(272 if rem else 273)-xx
     u=(xx-54)/437*w;v=(yy-83)/304*h
     if not(0<=u<w and 0<=v<h):continue
     col=np.array(tile.getpixel((int(u),int(v))),float);scale=rng.uniform(.9,1.075)
     tint=tuple(np.clip(col*scale,0,255).astype(int))+(93,)
     length=rng.uniform(6,15);pen.polygon([(u,v),(u+sign*length*.59,v+length*.13),(u+sign*length,v+length*.29),(u+sign*length*.32,v+length*.23+1.2)],fill=tint)
  tile=Image.alpha_composite(tile.convert('RGBA'),brush).convert('RGB')
 gutter(canvas,tile,R)
 data=np.zeros((h,w,3),dtype=np.float32);data[:,:,0]=255;data[:,:,1]=np.clip(rough*255,0,255);gutter(orm,rgb(data),R)
 dy,dx=np.gradient(height);norm=np.sqrt(1+dx*dx+dy*dy);vec=np.stack([-dx,dy,np.ones_like(dx)],axis=2)/norm[:,:,None]
 gutter(nrm,rgb(127.5+127.5*vec),R)
swatches={};d=ImageDraw.Draw(canvas);o=ImageDraw.Draw(orm);n=ImageDraw.Draw(nrm)
for i,(k,color) in enumerate(pal.items()):
 x=1210+(i%8)*102;y=1848+(i//8)*59;d.rectangle((x,y,x+70,y+49),fill=color);rr=.78 if k not in ('lip','eye','nose','white','ribbon_light','ribbon_shadow') else .46
 o.rectangle((x,y,x+70,y+49),fill=(255,round(rr*255),0));n.rectangle((x,y,x+70,y+49),fill=(128,128,255));swatches[k]=[(x+35)/N,1-(y+25)/N]
canvas.save(dst/(name+'-color.png'),optimize=True)
orm.resize((1024,1024),Image.Resampling.LANCZOS).save(dst/(name+'-orm.png'),optimize=True)
nrm.resize((1024,1024),Image.Resampling.LANCZOS).save(dst/(name+'-normal.png'),optimize=True)
(dst/(name+'-paint.json')).write_text(json.dumps({'size':N,'rects':rect,'swatches':swatches,'old':old},indent=2))

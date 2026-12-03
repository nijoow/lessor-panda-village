"""Paint a new UV atlas using only the approved MASTER drawing, no previous 3D assets.
Usage: python3 atlas.py Repa MASTER.png OUT_DIR   (Pillow)
Face/belly masks follow actual painted markings; eyes, nose, bow and fur geometry
are authored separately in build.py. The reference sheet is never a model plane.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
import hashlib,json,sys,math
name,source,out=sys.argv[1:4];out=Path(out);out.mkdir(exist_ok=True,parents=True)
ref=Image.open(source).convert('RGB').resize((1000,667),Image.Resampling.LANCZOS)
rem=name=='Remi';assert rem or name=='Repa'
canon={'Repa':'ca90bd6bfcb51e6c9e2df152c554e2b8434465e9fe57d4b8a1a7ade1457e504d','Remi':'71ad8da56cc1f2b3c8d9dd4df519d3c22fd5534e23528707691f5f97cf8129a9'}
sha=hashlib.sha256(Path(source).read_bytes()).hexdigest();assert sha==canon[name], 'Use the approved MASTER for this character.'
N=1536
palette={'coat':(245,125,41) if rem else (245,124,44),'ivory':(255,241,218),'paw':(109,55,30),'tail_dark':(129,65,34),'pad':(249,168,119),'ink':(57,23,13),'nose':(64,26,14),'ribbon':(248,98,92),'ribbon_light':(255,121,109),'ribbon_shadow':(204,61,60),'mouth':(87,31,27),'tongue':(252,139,126),'white':(255,251,237),'ear':(101,51,29),'eye':(46,25,19)}
atlas=Image.new('RGB',(N,N),palette['coat']);pen=ImageDraw.Draw(atlas)
# Each rectangle has a gutter. Metadata makes the Blender UV coordinates explicit.
rects={'face':(8,8,1000,708),'belly':(1012,8,1528,490),'ear':(1012,504,1528,905),'palm':(8,724,788,1084),'foot':(8,1098,788,1412),'sole':(806,920,1198,1270),'tail':(805,1284,1528,1424),'iris':(1214,924,1528,1268)}
cx=269 if rem else 273;floor=619 if rem else 606;scale=(floor-(95 if rem else 90))/2.70
# Compute screened masks and fill enclosed features (nose/mouth) inside the muzzle.
def patch(key,box,mode):
 crop=ref.crop(box);w,h=crop.size;m=Image.new('L',(w,h));mask=m.load();p=crop.load()
 for j in range(h):
  y=j+box[1]
  for i in range(w):
   x=i+box[0];R,G,B=p[i,j]
   if mode=='face':
    brow=(191 if not rem else 188)<x<(358 if not rem else 350) and 201<y<247
    cheek= (abs(x-cx)>64) and (261 if not rem else 268)<y<(375 if not rem else 379)
    muzzle=abs(x-cx)<68 and (259 if not rem else 277)<y<(358 if not rem else 379)
    if not (brow or cheek or muzzle):continue
   elif not (abs(x-cx)<77 and (395 if not rem else 399)<y<536):continue
   if R>205 and G>167 and B>117 and R-B>13 and G-B<64 and R-G<63:mask[i,j]=255
 outer=Image.new('L',(w+2,h+2));outer.paste(m,(1,1));ImageDraw.floodfill(outer,(0,0),128)
 m=outer.crop((1,1,w+1,h+1)).point(lambda c:0 if c==128 else 255).filter(ImageFilter.MedianFilter(3))
 col=Image.new('RGB',(w,h),palette['coat']);col.paste(palette['ivory'],(0,0,w,h),m.filter(ImageFilter.GaussianBlur(.38)))
 if mode=='face' and rem:
  pix=col.load()
  for j in range(h):
   for i in range(w):
    x=i+box[0];y=j+box[1];R,G,B=p[i,j]
    if 299<y<350 and (143<x<206 or 338<x<404) and R>170 and B-G> -30 and B>48 and R-G>70:
     pix[i,j]=(R,G,B)
 paste(key,col)
def paste(k,im):
 x,y,X,Y=rects[k];tile=im.resize((X-x,Y-y),Image.Resampling.LANCZOS);atlas.paste(tile,(x,y))
 atlas.paste(tile.crop((0,0,1,tile.height)).resize((3,tile.height)),(x-3,y));atlas.paste(tile.crop((tile.width-1,0,tile.width,tile.height)).resize((3,tile.height)),(X,y))
 atlas.paste(tile.crop((0,0,tile.width,1)).resize((tile.width,3)),(x,y-3));atlas.paste(tile.crop((0,tile.height-1,tile.width,tile.height)).resize((tile.width,3)),(x,Y))
fb=[54,83,491,387];bb=[175,388,369,549]
patch('face',fb,'face');patch('belly',bb,'belly')
# Ear artwork is taken from the unobstructed ear of each character, then
# extended under the scalp. A real cupped shell supplies its depth.
eb=[82,85,216,251] if not rem else [98,92,226,253]
crop=ref.crop(eb);q=crop.load()
for j in range(crop.height):
 for i in range(crop.width):
  R,G,B=q[i,j]
  if R>200 and G>157 and B>104 and R-B>13 and G-B<64:q[i,j]=palette['ivory']
  elif max(R,G,B)<92:q[i,j]=(84,39,23)
  else:q[i,j]=palette['ear']
paste('ear',crop.filter(ImageFilter.GaussianBlur(.42)))
def smooth(t):t=max(0,min(1,t));return t*t*(3-2*t)
def mix(a,b,t):return tuple(round(p+(q-p)*t)for p,q in zip(a,b))
def painttile(k,w,h,fn):
 im=Image.new('RGB',(w,h));im.putdata([fn(i/(w-1),j/(h-1)) for j in range(h) for i in range(w)]);paste(k,im);return im
# The front paw wraps completely: v runs shoulder->tip, u=0 outward, .25 back.
im=Image.new('RGB',(768,360));p=im.load()
for i in range(768):
 u=i/767;ed=.595+.031*math.cos(math.tau*(u-.06))+.008*math.sin(math.tau*u*4)
 for j in range(360):
  t=j/359;p[i,j]=mix(palette['coat'],palette['paw'],smooth((t-ed)/.017))
d=ImageDraw.Draw(im)
def ellipse(d,w,h,x,y,rx,ry,color):d.ellipse(((x-rx)*w,(y-ry)*h,(x+rx)*w,(y+ry)*h),fill=color)
for v in [(.389,.751,.052,.056),(.329,.839,.022,.023),(.390,.86,.025,.026),(.449,.841,.022,.023)]:ellipse(d,768,360,*v,palette['pad'])
# Quiet furred toe divisions on the dorsal side, absent on the palm.
for center in (.710,.815):
 points=[(round((center-.009*math.sin(math.pi*v))*768),round((.886+.058*v)*360)) for v in [i/16 for i in range(17)]]
 d.line(points,fill=(89,44,26),width=3)
paste('palm',im.filter(ImageFilter.GaussianBlur(.55)))
def toes(u,v):
 z=(1-v)*.59;fur=mix(palette['paw'],palette['coat'],smooth((z-(.223+.029*math.cos(math.tau*(u+.25))+.009*math.cos(math.tau*3*u)))/.020))
 t=smooth((z-.020)/.035)*(1-smooth((z-.11)/.05));c=.052+.009*math.sin(math.pi*min(1,z/.16))
 groove=math.exp(-(min(abs(u-.75+c),abs(u-.75-c))/.0065)**2)
 return mix(fur,(74,36,22),t*groove*.86)
painttile('foot',700,260,toes)
im=Image.new('RGB',(380,340),palette['paw']);d=ImageDraw.Draw(im)
for v in [(.5,.56,.18,.125),(.295,.34,.071,.065),(.5,.263,.075,.073),(.70,.34,.068,.065)]:ellipse(d,380,340,*v,palette['pad'])
paste('sole',im.filter(ImageFilter.GaussianBlur(.55)))
def bands(t,v):
 f=.004*math.sin(math.tau*v)+.002*math.sin(3*math.tau*v+.4);t+=f
 k=smooth((t-.18)/.014)*(1-smooth((t-.369)/.014))+smooth((t-.563)/.014)*(1-smooth((t-.772)/.014))
 return mix(palette['coat'],palette['tail_dark'],k)
painttile('tail',720,140,bands)
# Warm lower iris vignette and a dark pupil; the two highlights are actual relief geometry.
def iris(u,v):
 x=(u-.5)*2;y=(v-.5)*2;rad=(x*x+y*y)**.5
 k=smooth((v-.36)/.61)*(1-.47*smooth((rad-.70)/.28));a=mix((48,24,15),(127,72,40),k)
 return mix((34,18,15),a,smooth((((x/.74)**2+((y+.18)/.76)**2)**.5-.68)/.33))
painttile('iris',220,220,iris)
colors={};x=18
for k,col in palette.items():
 pen.rectangle((x,1452,x+53,1513),fill=col);colors[k]=[(x+26)/N,1-1482/N];x+=73
atlas.save(out/(name+'-atlas.png'),optimize=True)
(out/(name+'-atlas.json')).write_text(json.dumps(dict(name=name,size=N,rects=rects,colors=colors,center=cx,floor=floor,scale=scale,faceBox=fb,bellyBox=bb,earBox=eb,referenceSHA256=sha),indent=2))

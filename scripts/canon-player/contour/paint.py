"""Refine the cheek tips and paint fine, directional crown nap on the v2 atlas.
python paint.py V2_GLB_DIR OUT (Pillow / NumPy, no game dependency)."""
import json,struct,io,sys,math,hashlib
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
source,dst=map(Path,sys.argv[1:3]);dst.mkdir(exist_ok=True,parents=True)
def sm(a,b,x):
 t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
# Continuous crescents. The long, flat points on the lower edge of v2 are
# replaced by shorter tangencies; hair is suggested with strokes, not lobes.
cheek=[(170,282),(161,270),(148,267),(137,271),(122,275),(112,285),(105,298),(98,311),(99,327),(106,339),(110,346),(116,351),(122,354),(121,353),(120,351),(119,349),(126,357),(137,362),(147,363),(146,362),(144,360),(143,358),(156,364),(174,367),(190,366),(175,361),(163,351),(156,338),(150,326),(151,312),(155,299),(158,290),(164,284),(170,282)]
def curves(points):
 a=np.array(points,float);p=a[0];out=[]
 for i in range(1,len(a),3):
  b,c,d=a[i:i+3]
  for t in np.linspace(0,1,18,endpoint=False):out.append(p*(1-t)**3+b*3*(1-t)**2*t+c*3*(1-t)*t*t+d*t**3)
  p=d
 return np.array(out)
for who in ('Repa','Remi'):
 b=(source/(who+'.glb')).read_bytes();n=struct.unpack_from('<I',b,12)[0];doc=json.loads(b[20:20+n]);pbr=doc['materials'][0]['pbrMetallicRoughness'];image=doc['images'][doc['textures'][pbr['baseColorTexture']['index']]['source']];bv=doc['bufferViews'][image['bufferView']];off=28+n+bv.get('byteOffset',0)
 atlas=Image.open(io.BytesIO(b[off:off+bv['byteLength']])).convert('RGB');orig=np.array(atlas)
 assert atlas.size==(2048,2048)
 rem=who=='Remi';coat=np.array((245,125,41) if rem else (245,124,44),float);ivory=np.array((255,239,212),float);rng=np.random.default_rng(163+rem)
 rect=(8,8,1272,756);tile=atlas.crop(rect);w,h=tile.size;rows,cols=np.mgrid[0:h,0:w];x=54+437*cols/(w-1);y=83+304*rows/(h-1);v=np.array(tile,float)
 mask=Image.new('L',(2*w,2*h));d=ImageDraw.Draw(mask)
 for side in (-1,1):
  pts=curves(cheek)
  if rem:pts+=[6.3,5.2]
  if side==1:pts[:,0]=2*(275 if rem else 273)-pts[:,0]
  pts=(pts-[54,83])*[2*w/437,2*h/304];d.polygon(list(map(tuple,pts)),fill=255)
 new=np.asarray(mask.resize((w,h),Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(.65)),float)/255
 delta=ivory-coat
 old=np.clip(np.sum((v-coat)*delta,axis=2)/np.dot(delta,delta),0,1)
 weight=sm(262,276,y)*(1-sm(373,379,y))*sm(57,80,abs(x-(269 if rem else 273)))
 # Blush and its painted accents are user-approved and stay byte-identical.
 if rem:
  for bx in (172,371):
   d1=np.hypot((x-bx)/30,(y-323.5)/23);weight*=sm(1.,1.24,d1)
 v+=(new-old)[:,:,None]*delta*weight[:,:,None]
 tile=Image.fromarray(np.uint8(np.clip(v+.5,0,255)))
 strokes=Image.new('RGBA',(w,h));draw=ImageDraw.Draw(strokes)
 for side in (-1,1):
  for bx,by,angle in [(125,191,1.93),(106,242,2.10),(100,291,1.89),(113,335,1.24),(145,355,.64)]:
   for _ in range(21):
    xx=bx+rng.normal(0,7);yy=by+rng.normal(0,7);a=angle+rng.normal(0,.10);length=rng.uniform(2.1,4.7)
    if side==1:xx=2*(275 if rem else 273)-xx;a=math.pi-a
    u=(xx-54)/437*w;v0=(yy-83)/304*h
    if not (0<=u<w-1 and 0<=v0<h-1):continue
    col=np.array(tile.getpixel((int(u),int(v0))),float);light=rng.uniform(-12,13);col=tuple(np.clip(col+light*np.array([.55,.90,.72]),0,255).astype(int))+(95,)
    dx=math.cos(a)*length*w/437;dy=math.sin(a)*length*h/304
    draw.polygon([(u,v0),(u+.42*dx-.42,v0+.42*dy+.28),(u+dx,v0+dy),(u+.44*dx+.46,v0+.44*dy-.20)],fill=col)
 tile=Image.alpha_composite(tile.convert('RGBA'),strokes).convert('RGB');atlas.paste(tile,rect[:2])
 # Shallow painted fibres on the top, not a new normal map embossed on the skull.
 W,H=1068,122
 field=np.asarray(atlas.crop((80,15,80+W,15+H)),float).copy()
 im=Image.fromarray(field.astype('uint8')).convert('RGBA');mark=Image.new('RGBA',im.size);pen=ImageDraw.Draw(mark)
 for _ in range(760):
  x0=rng.uniform(5,W-5);y0=rng.uniform(4,H-4);a=(x0-W*.53)/(W*.46)*.87
  dx=math.sin(a)*rng.uniform(5,12);dy=math.cos(a)*rng.uniform(1.3,3.2);sg=rng.choice([-1,1])
  col=tuple(np.clip(coat+sg*np.array([7.,11.,8.]),0,255).astype(int))+(int(rng.integers(38,102)),)
  pen.polygon([(x0,y0),(x0+dx*.43-.9,y0+dy*.43),(x0+dx,y0+dy),(x0+dx*.43+.8,y0+dy*.45)],fill=col)
 im=Image.alpha_composite(im,mark);atlas.paste(im.convert('RGB'),(97,10))
 atlas.save(dst/(who+'-color.png'),optimize=True)
 a=np.array(atlas);outside=np.ones(a.shape[:2],bool);outside[8:756,8:1272]=False
 assert np.array_equal(a[outside],orig[outside])
 print(who,'changed albedo texels',np.sum(np.any(a!=orig,axis=2)))

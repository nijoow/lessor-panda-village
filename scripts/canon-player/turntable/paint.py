"""Author a short directional nap in the packed PBR maps. No runtime shaders."""
from pathlib import Path
import io
import json
import math
import struct
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

TILES={
    'face':(8,8,1272,756), 'ear':(1288,8,1660,390), 'belly':(1676,8,2040,425),
    'fur':(8,774,1016,1148), 'palm':(1032,774,2040,1148), 'foot':(8,1163,960,1469),
    'tail':(975,1163,2040,1469), 'earback':(850,1845,1199,2037),
}
def smooth(a,b,t):
    x=np.clip((t-a)/(b-a),0,1)
    return x*x*(3-2*x)

def unpack(path):
    data=path.read_bytes()
    size=struct.unpack_from('<I',data,12)[0]
    doc=json.loads(data[20:20+size])
    mat=doc['materials'][0]
    pbr=mat['pbrMetallicRoughness']
    maps={}
    for name,tex in [('color',pbr['baseColorTexture']),('normal',mat['normalTexture']),('orm',pbr['metallicRoughnessTexture'])]:
        idx=doc['textures'][tex['index']]['source']
        view=doc['bufferViews'][doc['images'][idx]['bufferView']]
        start=28+size+view.get('byteOffset',0)
        maps[name]=Image.open(io.BytesIO(data[start:start+view['byteLength']])).convert('RGB')
    return maps

def nap(name,w,h,rng):
    # Vary length and direction smoothly across each painted part. The long
    # axis of the brush follows the guard hairs and the tail's centerline.
    mask=Image.new('L',(w,h),128)
    draw=ImageDraw.Draw(mask)
    for _ in range(w*h//14):
        x=rng.uniform(-12,w+12);y=rng.uniform(-12,h+12)
        u,v=x/w,y/h
        if name=='tail':theta=.075*math.sin(v*math.tau)+.12*math.sin(u*5)
        elif name=='face':theta=math.pi/2-1.08*math.tanh((u-.5)*9)+.36*math.sin(v*4)
        elif name=='fur':theta=math.pi/2+.48*math.sin(u*math.tau+.47*v)
        else:theta=math.pi/2+.42*math.sin(u*6+.4*v)
        theta+=rng.normal(0,.17)
        length=rng.uniform(2.5,11.5)
        dx=math.cos(theta)*length;dy=math.sin(theta)*length
        shade=int(rng.uniform(84,174))
        draw.line([(x,y),(x+dx*.55,y+dy*.55+.32),(x+dx,y+dy)],fill=shade,width=1)
    return mask.filter(ImageFilter.GaussianBlur(.5))

def pad(atlas,tile,rect):
    x,y,X,Y=rect
    atlas.paste(tile,(x,y))
    for bounds,paste,size in (((0,0,1,tile.height),(x-2,y),(2,tile.height)),
                              ((tile.width-1,0,tile.width,tile.height),(X,y),(2,tile.height)),
                              ((0,0,tile.width,1),(x,y-2),(tile.width,2)),
                              ((0,tile.height-1,tile.width,tile.height),(x,Y),(tile.width,2))):
        atlas.paste(tile.crop(bounds).resize(size),paste)

def muzzle(albedo,master,who):
    h,w=albedo.shape[:2]
    ref=master.crop(tuple(round(c*master.width/1000) for c in (54,83,491,387)))
    ref=np.asarray(ref.resize((w,h),Image.Resampling.LANCZOS),float)
    R,G,B=ref.transpose(2,0,1)
    raw=smooth(161,221,G)*smooth(97,177,B)*(1-smooth(47,84,R-G))*smooth(8,19,R-B)
    layer=Image.fromarray(np.uint8(np.round(255*raw))).filter(ImageFilter.MedianFilter(3)).filter(ImageFilter.GaussianBlur(.8))
    alpha=np.asarray(layer,float)/255
    v,u=np.mgrid[0:h,0:w];x=54+437*u/(w-1);y=83+304*v/(h-1)
    rem=who=='Remi'
    dist=np.hypot((x-(269 if rem else 273))/61,(y-(328 if rem else 311))/(47 if rem else 44))
    use=smooth(.65,.87,dist)*(1-smooth(1.20,1.35,dist))*(1-smooth(66,76,abs(x-(269 if rem else 273))))
    ginger=np.array([245,125 if rem else 124,41 if rem else 44])
    cream=np.array([255,239,212])
    target=ginger+(cream-ginger)*alpha[...,None]
    return albedo+(target-albedo)*use[...,None]

def paint(src,masters,out):
    out.mkdir(parents=True,exist_ok=True)
    for who in ('Repa','Remi'):
        maps=unpack(src/(who+'.glb'))
        master=Image.open(masters/(who+'.png')).convert('RGB')
        rng=np.random.default_rng(5126 if who=='Repa' else 5186)
        for name,rect in TILES.items():
            x,y,X,Y=rect;w,h=X-x,Y-y
            etched=nap(name,w,h,rng)
            for kind,atlas in maps.items():
                box=tuple(round(c*atlas.width/2048) for c in rect)
                source=atlas.crop(box)
                a=np.asarray(source,dtype=float)
                layer=np.asarray(etched.resize(source.size,Image.Resampling.LANCZOS),float)-128
                if kind=='color':
                    if name=='face':a=muzzle(a,master,who)
                    a+=layer[...,None]*np.array([.096,.144,.121])
                    if name=='earback':
                        v,u=np.mgrid[0:h,0:w]
                        edge=smooth(.50,.98,np.hypot((u/(w-1)-.5)*2,(v/(h-1)-.48)*1.85))
                        a+=(edge-.35)[...,None]*[13.,9.,6.]
                elif kind=='normal':
                    gy,gx=np.gradient(layer)
                    a[:,:,0]-=gx*.94
                    a[:,:,1]+=gy*.94
                    n=a/127.5-1
                    a=(n/np.maximum(1e-6,np.linalg.norm(n,axis=2,keepdims=True))+1)*127.5
                else:a[:,:,1]=np.clip(a[:,:,1]+layer*.20,160,243)
                pad(atlas,Image.fromarray(np.uint8(np.clip(a+.5,0,255))),box)
        for kind,im in maps.items():im.save(out/f'{who}-{kind}.png',optimize=True)

if __name__=='__main__':paint(*map(Path,sys.argv[1:4]))

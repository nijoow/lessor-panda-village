"""Paint from each approved MASTER. Inputs are the v4 packed GLB and measured tail UVs."""
from pathlib import Path
import json,math,struct,sys,io
import numpy as np
from PIL import Image,ImageFilter,ImageDraw

source,masters,samples,out=map(Path,sys.argv[1:5])
out.mkdir(parents=True,exist_ok=True)
tiles={'face':(8,8,1272,756),'ear':(1288,8,1660,390),'iris':(1288,407,1660,756),'mouth':(1032,1485,1378,1832),'tail':(975,1168,2040,1468),'foot':(8,1163,960,1469),'belly':(1676,8,2040,425),'palm':(1032,774,2040,1148)}
def sm(lo,hi,x):
    a=np.clip((x-lo)/(hi-lo),0,1)
    return a*a*(3-2*a)
def mix(a,b,k):
    return a+(np.asarray(b)-a)*k[...,None]
def texture(glb,kind):
    raw=glb.read_bytes();n=struct.unpack_from('<I',raw,12)[0];j=json.loads(raw[20:n+20])
    tex=j['materials'][0]['pbrMetallicRoughness'][kind]['index']
    bv=j['bufferViews'][j['images'][j['textures'][tex]['source']]['bufferView']]
    start=28+n+bv.get('byteOffset',0)
    return Image.open(io.BytesIO(raw[start:start+bv['byteLength']])).convert('RGB')
def put(image,key,data):
    tile=Image.fromarray(np.uint8(np.clip(data+.5,0,255)));x,y,X,Y=tiles[key];image.paste(tile,(x,y))
    for box,at,size in [((0,0,1,tile.height),(x-4,y),(4,tile.height)),((tile.width-1,0,tile.width,tile.height),(X,y),(4,tile.height)),((0,0,tile.width,1),(x,y-4),(tile.width,4)),((0,tile.height-1,tile.width,tile.height),(x,Y),(tile.width,4))]:
        image.paste(tile.crop(box).resize(size),at)
def fit(t,v,dark):
    # Fit two closed bands to visible MASTER pixels. Penalise excessive tilt.
    bins=120
    cost=np.where(dark, .5/dark.sum(),-.5/(~dark).sum())
    def score(boundaries,coord):
        a,b,c,d=boundaries
        fill=((coord>a)&(coord<b))|((coord>c)&(coord<d))
        return .5+cost[fill].sum()
    old=[.186,.378,.57,.777];best=(score(old,t),0,0,old)
    for amp in (0,.035,.07,.105,.14):
        for phase in ([0] if amp==0 else np.arange(12)*math.tau/12):
            coord=np.clip(t+amp*np.cos(math.tau*v+phase)*np.sin(math.pi*t),0,1)
            sums=np.r_[0,np.cumsum(np.bincount(np.minimum(bins-1,(coord*bins).astype(int)),weights=cost,minlength=bins))]
            states={0:(0.,[])}
            for i,(lo,hi) in enumerate([(11,35),(17,35),(17,37),(18,37)]):
                next_states={}
                for a,(val,path) in states.items():
                    for b in range(a+lo,min(a+hi+1,bins-14)):
                        s=val+((sums[b]-sums[a]) if i%2 else 0)-.11*(b/bins-old[i])**2
                        if b not in next_states or s>next_states[b][0]:next_states[b]=(s,path+[b/bins])
                states=next_states
            for pos,(val,path) in states.items():
                if bins-pos>40:continue
                utility=.5+val-.075*amp
                if utility>best[0]:best=(utility,float(amp),float(phase),path)
    _,amp,phase,bounds=best
    return amp,phase,bounds,score(old,t),score(bounds,t+amp*np.cos(math.tau*v+phase)*np.sin(math.pi*t))
for who in ['Repa','Remi']:
    rem=who=='Remi';rng=np.random.default_rng(501+rem);coat=np.array([245,125,41]if rem else[245,124,44]);ivory=np.array([255,239,212])
    source_glb=source/(who+'.glb');atlas=texture(source_glb,'baseColorTexture')
    master=Image.open(masters/(who+'.png')).convert('RGB')
    reference=np.asarray(master.resize((1000,667),Image.Resampling.LANCZOS),float)
    def source_tile(box,w,h):
        scaled=tuple(round(n*master.width/1000)for n in box)
        return np.asarray(master.crop(scaled).resize((w,h),Image.Resampling.LANCZOS),float)
    face=np.array(atlas.crop(tiles['face']),float);h,w=face.shape[:2]
    raw=source_tile((54,83,491,387),w,h);R,G,B=raw.transpose(2,0,1);v,u=np.mgrid[0:h,0:w];x=54+437*u/(w-1);y=83+304*v/(h-1)
    cx=269 if rem else 273
    cream=sm(162,225,G)*sm(99,178,B)*(1-sm(48,86,R-G))*sm(8,19,R-B)
    soft=Image.fromarray(np.uint8(255*cream)).filter(ImageFilter.MedianFilter(3)).filter(ImageFilter.GaussianBlur(.66))
    cream=sm(.21,.79,np.asarray(soft.filter(ImageFilter.GaussianBlur(1.45)),dtype=float)/255)
    locale=sm(58,73,abs(x-cx))*sm(256,269,y)*(1-sm(374,380,y))
    noise=np.asarray(Image.fromarray(rng.integers(0,255,(95,160),dtype=np.uint8)).resize((w,h),Image.Resampling.BICUBIC),float)/127.5-1
    new=mix(coat,ivory,cream)+noise[...,None]*[1.2,1.9,1.3]
    if rem:
        blush=sm(63,120,R-G)*sm(.48,.66,(B+1)/(G+1))*sm(155,218,R)
        permit=np.maximum(1-sm(.85,1.10,np.hypot((x-172)/30,(y-323)/24)),1-sm(.85,1.10,np.hypot((x-371)/30,(y-323)/24)))
        new=mix(new,np.minimum(255,raw*.86+np.array([255,144,127])*.14),blush*permit)
    face=mix(face,new,locale);put(atlas,'face',face)
    belly=np.array(atlas.crop(tiles['belly']),float);h,w=belly.shape[:2]
    raw=source_tile((175,388,369,549),w,h);R,G,B=raw.transpose(2,0,1)
    cream=sm(168,225,G)*sm(105,178,B)*(1-sm(48,86,R-G))*sm(8,19,R-B)
    alpha=np.asarray(Image.fromarray(np.uint8(255*cream)).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.GaussianBlur(.72)),float)/255
    belly=mix(coat,ivory,alpha);put(atlas,'belly',belly)
    # Trace the ivory inner ear and its little inward curl at the artwork's
    # original resolution. Dilate just enough to remove paper-sized pinholes.
    ear=np.array(atlas.crop(tiles['ear']),float);h,w=ear.shape[:2];raw=source_tile((98,92,226,253)if rem else(82,85,216,251),w,h)
    # A continuous ear helix. The under-forehead part is extended from
    # the visible curve so the marking also works in three-quarter views.
    controls=[(.30,.079),(.20,.067),(.092,.233),(.071,.392),
              (.042,.573),(.071,.774),(.136,.886),
              (.168,.860),(.195,.833),(.219,.806),
              (.168,.657),(.153,.482),(.188,.357),
              (.211,.290),(.239,.254),(.268,.238),
              (.288,.322),(.319,.379),(.384,.436),
              (.356,.431),(.337,.432),(.322,.441),
              (.344,.478),(.401,.526),(.461,.526),
              (.521,.496),(.604,.430),(.654,.392),
              (.584,.240),(.439,.110),(.30,.079)]
    mask=Image.new('L',(2*w,2*h));pts=[];points=np.array(controls);start=points[0]
    for j in range(1,len(points),3):
        b0,c0,d0=points[j:j+3]
        for t0 in np.linspace(0,1,28,endpoint=False):
            q=(1-t0)**3*start+3*(1-t0)**2*t0*b0+3*(1-t0)*t0**2*c0+t0**3*d0
            pts.append((q[0]*w*2,q[1]*h*2))
        start=d0
    ImageDraw.Draw(mask).polygon(pts,fill=255)
    alpha=np.asarray(mask.resize((w,h),Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(.46)),float)/255
    v,u=np.mgrid[0:h,0:w];copper=np.array([101,50,28])+4*np.sin(np.pi*u/w)[...,None]
    put(atlas,'ear',mix(copper,ivory,alpha))
    data=np.asarray(json.loads((samples/(who+'-tail.json')).read_text()));x,y,t,v=data.T;rgb=reference[y.astype(int),x.astype(int)]
    dark=(rgb[:,0]<163)&(rgb[:,0]>70)&(rgb[:,1]<105);ginger=(rgb[:,0]>186)&(rgb[:,1]>70)&(rgb[:,1]<185)&(rgb[:,2]<100)
    keep=dark|ginger;amp,phase,bounds,before,after=fit(t[keep],v[keep],dark[keep])
    tail=np.array(atlas.crop(tiles['tail']),float);h,w=tail.shape[:2];v,t=np.mgrid[0:h,0:w];v=v/(h-1);t=t/(w-1)
    f=t+amp*np.cos(math.tau*v+phase)*np.sin(np.pi*t)+.0018*np.sin(5*math.tau*v)
    a,b,c,d=bounds;edge=.009
    mask=sm(a-edge,a+edge,f)*(1-sm(b-edge,b+edge,f))+sm(c-edge,c+edge,f)*(1-sm(d-edge,d+edge,f))
    tail=mix(coat,[124,64,35],mask)+(1.5*np.sin(np.pi*t)+.8*np.cos(math.tau*v))[...,None]*[.6,1,.7]
    put(atlas,'tail',tail)
    # Use warm reflected light in the lower iris and a softer pupil transition.
    if rem:
        iris=np.array(atlas.crop(tiles['iris']),float);h,w=iris.shape[:2];v,u=np.mgrid[0:h,0:w]
        v=v/(h-1);u=u/(w-1);q=np.hypot((u-.5)*2,(v-.5)*2)
        strength=sm(.32,.85,v)*(1-sm(.78,1,q))*(1-sm(145,210,iris[:,:,1]))
        iris+=strength[...,None]*[17,6,-1];put(atlas,'iris',iris)
    mouth=np.array(atlas.crop(tiles['mouth']),float);h,w=mouth.shape[:2];v,u=np.mgrid[0:h,0:w];v=v/(h-1);u=u/(w-1)
    if rem:
        tongue=1-sm(.96,1.03,np.hypot((u-.5)/.44,(v-.776)/.258))
        mouth=mix(mix(np.array([76,31,34]),[160,65,56],sm(.09,.95,v)),[251,146,128],tongue)
        mouth-=np.exp(-((u-.5)/.020)**2)[...,None]*(tongue*(1-sm(.64,.81,v)))[...,None]*[11,6,5]
        put(atlas,'mouth',mouth)
    foot=np.array(atlas.crop(tiles['foot']),float);h,w=foot.shape[:2];v,u=np.mgrid[0:h,0:w];v=v/(h-1);u=u/(w-1);z=.59*(1-v)
    angle=u*math.tau;front=np.maximum(0,-np.sin(angle))
    instep=.170+.088*front**1.5+.012*np.cos(3*angle+.30)+.004*np.sin(9*angle)
    dye=1-sm(instep-.009,instep+.009,z)
    foot=mix(coat,np.array([108,54,31]),dye)+(1.7*np.sin(np.pi*v))[...,None]*[.5,.9,.6]
    extent=sm(.018,.045,z)*(1-sm(.111,.162,z));c=.048+.016*np.sin(np.pi*np.clip((z-.025)/.15,0,1))
    seam=np.exp(-(np.minimum(abs(u-.75+c),abs(u-.75-c))/.0067)**2)*extent
    foot=mix(foot,(69,35,24),.70*seam);put(atlas,'foot',foot)
    if rem:
        orm=texture(source_glb,'metallicRoughnessTexture')
        l,t,L,T=[int(round(n*orm.width/2048))for n in tiles['iris']]
        area=np.array(orm.crop((l,t,L,T)));h,w=area.shape[:2];v,u=np.mgrid[0:h,0:w]
        rad=np.hypot(2*u/(w-1)-1,2*v/(h-1)-1)
        area[:,:,1]=np.round(255*(.239+.044*sm(.48,1,rad))).astype('uint8')
        orm.paste(Image.fromarray(area),(l,t));orm.save(out/(who+'-orm.png'),optimize=True)
    atlas.save(out/(who+'-color.png'),optimize=True)
    (out/(who+'-bands.json')).write_text(json.dumps(dict(samples=int(keep.sum()),baselineBalancedAccuracy=before,balancedAccuracy=after,boundaries=bounds,tilt=amp,phase=phase),indent=2))

"""Extract the core face (exclude the ears, bow and separate tail) from each MASTER."""
import numpy as np,json,sys
from PIL import Image
from pathlib import Path
src,out=map(Path,sys.argv[1:]);out.mkdir(parents=True,exist_ok=True)
for w in ['Repa','Remi']:
 a=np.asarray(Image.open(src/(w+'.png')).convert('RGB').resize((1000,667)),float);R,G,B=a.transpose(2,0,1);points=[]
 for y in range(195,366):
  mask=((R[y]>180)&(G[y]>77)&(G[y]>1.6*B[y])&(R[y]-G[y]>70)) if y<237 else ((R[y]-B[y]>17)|(R[y]<182))
  x=np.flatnonzero(mask&(np.arange(1000)>56)&(np.arange(1000)<489))
  points.append((x[0],x[-1]))
 p=np.array(points);ys=np.arange(195,366);fit=[]
 # A single low-order arc follows the envelope, not individual fur notches.
 for side in (0,1):
  ok=(ys>=211)&(ys<=(364 if side==0 else 349))
  values=p[:,side].copy()
  if side:
   center=np.median(p[(ys>=248)&(ys<=343)].mean(axis=1))
   values[ys>349]=(2*center-p[ys>349,0]).round().astype(int);ok=ys>=211
  poly=np.polynomial.Chebyshev.fit(ys[ok],values[ok],4)
  fit.append(poly(np.clip(ys,211,365)))
 p=np.stack(fit,axis=1)
 (out/(w+'-outline.json')).write_text(json.dumps(p.tolist()))

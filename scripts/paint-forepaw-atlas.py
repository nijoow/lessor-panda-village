"""Make two seamless sRGB forepaw UV atlases. Radial U=.5 faces the body."""
from PIL import Image,ImageDraw,ImageFilter
from pathlib import Path
import math,sys
root=Path(sys.argv[1]);root.mkdir(parents=True,exist_ok=True)
for name,fur,tip in [('Repa',(245,124,44),(91,46,30)),('Remi',(250,127,42),(91,47,31))]:
 w,h=768,512; im=Image.new('RGB',(w,h));px=im.load()
 for x in range(w):
  a=math.tau*x/w;bound=.56+.021*math.cos(a)+.009*math.sin(3*a)
  for y in range(h):
   t=(1-y/(h-1))*1.22-.2;k=max(0,min(1,(t-bound)/.035));k=k*k*(3-2*k);shade=.985+.015*math.cos(a)+.01*math.cos((t-.1)*5)
   px[x,y]=tuple(round(((1-k)*f+k*d)*shade) for f,d in zip(fur,tip))
 draw=ImageDraw.Draw(im)
 def pad(u,t,rx,ry):
  cx=(u-.106)*w;cy=h*(1-(t+.2)/1.22);draw.ellipse([cx-rx*w,cy-ry*h,cx+rx*w,cy+ry*h],fill=(227,150,111))
 pad(.50,.725,.058,.054);pad(.437,.837,.024,.026);pad(.5,.868,.028,.029);pad(.563,.837,.024,.026)
 im.filter(ImageFilter.GaussianBlur(.55)).save(root/(name+'-paw.png'))

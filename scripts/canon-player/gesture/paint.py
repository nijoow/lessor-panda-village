"""Two closed pigment bands on a brush with uniform roughness and neutral normal."""
from pathlib import Path
import sys
import numpy as np
from PIL import Image

here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent/'turntable'))
from paint import unpack

def run(src,out):
    out.mkdir(exist_ok=True,parents=True)
    for who in ('Repa','Remi'):
        for kind,atlas in unpack(src/(who+'.glb')).items():
            w=atlas.width
            box=tuple(round(v*w/2048) for v in (972,1160,2043,1472))
            x0,y0,x1,y1=box
            if kind=='color':
                u=(np.arange(x0,x1)+.5-975.5)/1064
                centers=(.253,.416,.584,.762) if who=='Repa' else (.251,.418,.587,.767)
                def edge(v):return np.clip((u-v)*1064+.5,0,1)
                a,b,c,d=centers
                dark=edge(a)-edge(b)+edge(c)-edge(d)
                base=np.array([245,125 if who=='Remi' else 124,41 if who=='Remi' else 44])
                rgb=base+(np.array([124,64,35])-base)*dark[:,None]
                patch=Image.fromarray(np.repeat(rgb[None,:,:],y1-y0,axis=0).round().astype('uint8'))
            else:
                patch=Image.new('RGB',(x1-x0,y1-y0),(128,128,255) if kind=='normal' else (255,207,0))
            atlas.paste(patch,(x0,y0));atlas.save(out/f'{who}-{kind}.png',optimize=True)
if __name__=='__main__':run(*map(Path,sys.argv[1:]))

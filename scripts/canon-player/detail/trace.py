"""Trace only the approved crown and lateral cheek outline, in MASTER coordinates."""
from PIL import Image,ImageFilter
from pathlib import Path
import json,numpy as np,sys
src,out=map(Path,sys.argv[1:3]);out.mkdir(parents=True,exist_ok=True)
for who in ('Repa','Remi'):
 a=np.asarray(Image.open(src/(who+'.png')).convert('RGB').resize((1000,667),Image.Resampling.LANCZOS)).astype(float)
 R,G,B=a.transpose(2,0,1);orange=(R>164)&(G>70)&(G<198)&(G>1.49*B)&(R-G>60)
 heights=[]
 for x in range(1000):
  yy=np.where(orange[89:189,x])[0];heights.append(int(89+yy[0]) if len(yy) else 161)
 a1=np.array(heights);heights=np.convolve(np.pad(a1,(5,5),mode='edge'),np.exp(-.5*(np.arange(-5,6)/1.90)**2)/np.exp(-.5*(np.arange(-5,6)/1.90)**2).sum(),mode='valid')
 fg=(R-B>15)|(R<190);left=[];right=[]
 for y in range(667):
  row=fg[y,50:490].copy();bg=np.flatnonzero(~row)
  gaps=np.split(bg,np.nonzero(np.diff(bg)!=1)[0]+1)
  for g in gaps:
   if 0<len(g)<=3:row[g]=True
  ix=np.flatnonzero(row);runs=np.split(ix,np.nonzero(np.diff(ix)!=1)[0]+1)
  longest=max(runs,key=len)
  left.append(int(longest[0]+50) if len(longest) else 130);right.append(int(longest[-1]+50) if len(longest) else 408)
 (out/(who+'-trace.json')).write_text(json.dumps({'top':heights.round(2).tolist(),'left':left,'right':right},separators=(',',':')))

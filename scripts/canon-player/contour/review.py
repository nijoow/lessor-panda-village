"""Reimport the actual GLB, then turn the camera from front to 3/4 and back
with constant focal scale. Same studio, time and framing for both editions.
Blender -b -P review.py -- model.glb OUTPUT
"""
import sys,runpy,math
from pathlib import Path
from mathutils import Vector as V
# The existing portrait studio writes its fixed front, oblique, profile and
# full-body stills first. Reuse its exact lights and camera for the turn.
args=sys.argv[sys.argv.index('--')+1:]
studio=runpy.run_path(str(Path(__file__).resolve().parents[1]/'detail'/'render.py'),run_name='__main__')
sc=studio['sc'];studio['setpose']('Idle',0);studio['expression']({});sc.cycles.samples=8
for i in range(32):
 phase=i/32;angle=.70*(1-math.cos(phase*2*math.pi))/2
 studio['shoot'](f'contour-{i:02}',(.045,-.17,1.96),(8*math.sin(angle),-8*math.cos(angle),.045),2.55,(480,372))

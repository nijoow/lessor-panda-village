"""Regenerate from both saved editions, without overwriting either.
python generate.py --output NEW_DIR [--blender PATH]
Uses Python with NumPy/Pillow, Blender 5.1 and this project's Node deps.
"""
from pathlib import Path
import argparse,sys,subprocess,shutil
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--output',type=Path,required=True);ap.add_argument('--blender',default=shutil.which('blender')or'/Applications/Blender.app/Contents/MacOS/Blender')
 a=ap.parse_args();here=Path(__file__).resolve().parent;project=here.parents[2];detail=here.parent/'detail';out=a.output.resolve();out.mkdir(exist_ok=False,parents=True)
 src=project/'assets/player/source';public=project/'public/models/player/canon-portrait-v2'
 run=lambda *argv:subprocess.run(list(argv),check=True,cwd=project)
 run(sys.executable,here/'paint.py',public,out/'paint')
 for w in ['Repa','Remi']:
  original=src/'canon-portrait-v2'/(w+'.blend')
  run(a.blender,'-b',original,'--python-exit-code','1','-P',here/'shape.py','--',src/'canon-studio-v1',out/'hero',out/'paint')
  run('node',here/'clip-weights.mjs',public,out/'hero',w)
  run('node',detail/'performance.mjs',out/'hero',w)
  run(a.blender,'-b',out/'hero'/(w+'.blend'),'--python-exit-code','1','-P',here/'verify_native.py','--',original,out/(w+'-native.json'))
 run('node',here/'measure.mjs',public,out/'hero',out/'proportions.json')
 run('node',detail/'distance.mjs',out/'hero',out/'distance')
if __name__=='__main__':main()

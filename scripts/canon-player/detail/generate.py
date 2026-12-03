"""Generate v2 from the original editable v1 sources, without touching either
published edition. Requires Blender 5.1, Node and a Python with NumPy/Pillow.
python generate.py --source assets/player/source/canon-studio-v1 --out NEW_DIR
"""
import argparse,sys,shutil,subprocess
from pathlib import Path
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--source',required=True,type=Path);ap.add_argument('--out',required=True,type=Path);ap.add_argument('--blender',default=shutil.which('blender') or '/Applications/Blender.app/Contents/MacOS/Blender');args=ap.parse_args()
 source=args.source.resolve();dst=args.out.resolve();dst.mkdir(parents=True,exist_ok=False);here=Path(__file__).resolve().parent
 run=lambda cmd:subprocess.run(cmd,check=True)
 run([sys.executable,here/'trace.py',source/'masters',dst/'paint'])
 for w in ['Repa','Remi']:
  run([sys.executable,here.parent/'atlas.py',w,source/'masters'/(w+'.png'),dst/'v1-paint'])
  run([sys.executable,here/'paint.py',w,dst/'v1-paint',dst/'paint'])
  run([args.blender,'-b',source/(w+'.blend'),'--python-exit-code','1','-P',here/'sculpt.py','--',dst/'paint',dst/'models'])
  run(['node',here/'performance.mjs',dst/'models',w])
  run([args.blender,'-b',dst/'models'/(w+'.blend'),'--python-exit-code','1','-P',here/'check_face.py','--',dst/(w+'-facial-check.json')])
if __name__=='__main__':main()

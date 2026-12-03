"""Build both characters independently. Needs Blender 5.1 and Python with Pillow.

python3 scripts/canon-player/generate.py --masters path/to/masters --output NEW_DIR
Input files: Repa.png and Remi.png, verified against the approved MASTER hashes.
Output includes editable native sources, packed GLBs and bind-landmark manifests.
The public models are never overwritten. Run check.mjs on OUTPUT/models for
exported contact/UV checks; check_source.py inspects each editable coat.
"""
from pathlib import Path
from subprocess import run
import argparse,shutil,sys
ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--masters',required=True,type=Path);ap.add_argument('--output',required=True,type=Path);ap.add_argument('--blender',default=shutil.which('blender') or '/Applications/Blender.app/Contents/MacOS/Blender')
def main(args):
 here=Path(__file__).resolve().parent;out=args.output.resolve();out.mkdir(exist_ok=False,parents=True)
 for name in ('Repa','Remi'):
  run([sys.executable,here/'atlas.py',name,args.masters/(name+'.png'),out/'paint'],check=True)
  run([args.blender,'-b','--factory-startup','--python-exit-code','1','-P',here/'build.py','--',name,out/'paint',out/'models'],check=True)
if __name__=='__main__':main(ap.parse_args())

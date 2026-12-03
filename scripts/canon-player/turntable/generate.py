"""Build the all-angle edition from v5. Use a new output directory for every pass."""
import argparse
from pathlib import Path
import shutil
import subprocess
import sys

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('output',type=Path)
    p.add_argument('--blender',default=shutil.which('blender') or '/Applications/Blender.app/Contents/MacOS/Blender')
    p.add_argument('--prepared',type=Path,help='Reuse an existing measured/ and paint/ directory')
    args=p.parse_args()
    here=Path(__file__).resolve().parent
    project=here.parents[2]
    art=project/'assets/player/source'
    models=project/'public/models/player'
    detail=here.parent/'detail'
    dest=args.output.resolve()
    dest.mkdir(parents=True,exist_ok=False)
    prep=args.prepared.resolve() if args.prepared else dest
    def run(*argv):
        subprocess.run(argv,check=True,cwd=project)
    def blender(scene,script,*opts):
        run(args.blender,'-b',scene,'-t','6','--python-exit-code','1','-P',script,'--',*opts)
    if not args.prepared:
        masters=art/'canon-studio-v1/masters'
        run(sys.executable,detail/'trace.py',masters,prep/'measured')
        run(sys.executable,here/'paint.py',models/'canon-studio-v5',masters,prep/'paint')
    for who in ('Repa','Remi'):
        original=art/'canon-studio-v5'/(who+'.blend')
        native=dest/(who+'.blend')
        blender(original,here/'shape.py',prep/'measured',prep/'paint',dest)
        blender(native,detail/'export_runtime.py',dest)
        run('node',here.parent/'contour/clip-weights.mjs',models/'canon-studio-v5',dest,who)
        run('node',detail/'performance.mjs',dest,who)
        blender(native,detail/'check_face.py',dest/(who+'-face.json'))
        blender(native,here.parent/'check_source.py',dest/(who+'-body.json'))
        blender(native,here/'check_form.py',dest/(who+'-form.json'))
        blender(native,here/'check_pads.py',dest/(who+'-pads.json'))
    run('node',detail/'check_runtime.mjs',dest,models/'canon-studio-v1',art/'canon-studio-v1',dest/'runtime.json')
    run('node',detail/'distance.mjs',dest,dest/'distance')
    run('node',detail/'check_distance.mjs',dest,dest/'distance',dest/'distance-qa.json')
    run('node',here/'check_brush.mjs',dest,dest/'distance',dest/'brush-runtime.json')

if __name__=='__main__':main()

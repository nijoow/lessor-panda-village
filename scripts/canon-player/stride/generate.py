"""Build the v9 gait from v8, or the v9.1 shoulder refinement from the v9 masters."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import argparse
import json
import shutil
import subprocess
import sys

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    parser.add_argument('--shoulders', action='store_true', help='Use the v9 gait master and refine the shoulder surface')
    parser.add_argument('--blender',default=shutil.which('blender') or '/Applications/Blender.app/Contents/MacOS/Blender')
    args=parser.parse_args();out=args.output.resolve();out.mkdir(exist_ok=False,parents=True)
    here=Path(__file__).resolve().parent;root=here.parents[2]
    baseline = 'canon-stride-v9' if args.shoulders else 'canon-polish-v8'
    author = 'relax_shoulders.py' if args.shoulders else 'model.py'
    source=root/'assets/player/source'/baseline;game=root/'public/models/player'/baseline;detail=here.parent/'detail'
    cfg=json.loads((root/'src/constants/playerStride.json').read_text())
    def run(*cmd):subprocess.run(cmd,cwd=root,check=True)
    def build(w):
        run(args.blender,'-b',source/(w+'.blend'),'-t','3','--python-exit-code','1','-P',here/author,'--',out)
        run(args.blender,'-b',out/(w+'.blend'),'-t','3','--python-exit-code','1','-P',detail/'export_runtime.py','--',out)
        run('node',here.parent/'contour/clip-weights.mjs',game,out,w)
        if not args.shoulders:
            path=out/(w+'-performance.json');perf=json.loads(path.read_text())
            for kind in ('Walk','Run'):
                keys=perf[w+kind];factor=(cfg[kind.lower()]['frames']/100)/keys[-1][0]
                for key in keys:key[0]*=factor
            path.write_text(json.dumps(perf,separators=(',',':')))
        run('node',detail/'performance.mjs',out,w)
    with ThreadPoolExecutor(2) as pool:list(pool.map(build,('Repa','Remi')))
    run(sys.executable,here/'verify.py',out,args.blender)
    if args.shoulders:
        run('node',here/'check_shoulders.mjs',game,out,out/'shoulder-comparison.json')
if __name__=='__main__':main()

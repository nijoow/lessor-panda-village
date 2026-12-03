"""Generate independent v8 polish masters, retargeted clips and runtime GLBs from v6."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import argparse
import shutil
import subprocess
import sys


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('output', type=Path)
    p.add_argument('--paint', type=Path)
    p.add_argument('--blender', default=shutil.which('blender') or '/Applications/Blender.app/Contents/MacOS/Blender')
    args = p.parse_args()
    here = Path(__file__).resolve().parent
    project = here.parents[2]
    source = project / 'assets/player/source/canon-turntable-v6'
    runtime = project / 'public/models/player/canon-turntable-v6'
    detail = here.parent / 'detail'
    out = args.output.resolve()
    out.mkdir(parents=True, exist_ok=False)
    colors = args.paint.resolve() if args.paint else out / 'paint'

    def run(*cmd):
        subprocess.run(cmd, cwd=project, check=True)

    def blender(native, script, *argv):
        run(args.blender, '-b', native, '-t', '4', '--python-exit-code', '1', '-P', script, '--', *argv)

    if not args.paint:
        run(sys.executable, here / 'paint.py', runtime, colors)

    def character(w):
        name = w + '.blend'
        blender(source / name, here / 'model.py', out, colors)
        blender(out / name, detail / 'export_runtime.py', out)
        run('node', here.parent / 'contour/clip-weights.mjs', runtime, out, w)
        run('node', detail / 'performance.mjs', out, w)

    with ThreadPoolExecutor(2) as ex:
        list(ex.map(character, ('Repa', 'Remi')))
    run(sys.executable, here / 'verify.py', out, '--blender', args.blender)


if __name__ == '__main__':
    main()

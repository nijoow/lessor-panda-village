"""Check a v8 polish delivery at native and engine resolution, then build and check its LOD."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import argparse
import shutil
import subprocess
import sys


def verify(directory, blender):
    here = Path(__file__).resolve().parent
    project = here.parents[2]
    detail = here.parent / 'detail'
    orbit = here.parent / 'turntable'
    gesture = here.parent / 'gesture'
    directory = directory.resolve()

    def run(*cmd):
        subprocess.run(cmd, cwd=project, check=True)

    def character(w):
        for tool, suffix in (
            (here.parent / 'check_source.py', 'body'),
            (orbit / 'check_form.py', 'form'),
            (orbit / 'check_pads.py', 'pads'),
            (detail / 'check_face.py', 'face'),
            (here / 'measure.py', 'measure'),
            (gesture / 'sample_export.py', 'native'),
        ):
            run(blender, '-b', directory / (w + '.blend'), '-t', '3', '--python-exit-code', '1', '-P', tool, '--', directory / (w + '-' + suffix + '.json'))

    with ThreadPoolExecutor(2) as threads:
        list(threads.map(character, ('Repa', 'Remi')))
    run('node', gesture / 'check_export.mjs', directory, directory, directory / 'native-parity.json')
    run(
        'node',
        detail / 'check_runtime.mjs',
        directory,
        project / 'public/models/player/canon-studio-v1',
        project / 'assets/player/source/canon-studio-v1',
        directory / 'runtime.json',
        'polish-v8',
    )
    run('node', detail / 'distance.mjs', directory, directory / 'distance')
    run('node', detail / 'check_distance.mjs', directory, directory / 'distance', directory / 'distance-qa.json')
    run('node', orbit / 'check_brush.mjs', directory, directory / 'distance', directory / 'brush-runtime.json')
    run(sys.executable, here / 'check_paint.py', directory, project / 'public/models/player/canon-turntable-v6')


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('directory', type=Path)
    p.add_argument('--blender', default=shutil.which('blender') or '/Applications/Blender.app/Contents/MacOS/Blender')
    a = p.parse_args()
    verify(a.directory, a.blender)

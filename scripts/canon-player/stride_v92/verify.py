"""Verify v9.2 skinning, non-gait performances, foot contacts, pad exposure, and both LODs."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json
import subprocess
import sys


def verify(out, blender):
  here = Path(__file__).resolve().parent
  project = here.parents[2]
  detail = here.parent / 'detail'
  orbit = here.parent / 'turntable'
  gesture = here.parent / 'gesture'
  stride = here.parent / 'stride'

  def run(*cmd):
    subprocess.run(cmd, cwd=project, check=True)

  def sample(w):
    jobs = (
      (here.parent / 'check_source.py', 'body'),
      (orbit / 'check_form.py', 'form'),
      (orbit / 'check_pads.py', 'pads'),
      (detail / 'check_face.py', 'face'),
      (here / 'check_skin.py', 'rest'),
      (gesture / 'sample_export.py', 'native'),
    )
    for tool, suffix in jobs:
      run(blender, '-b', out / (w + '.blend'), '-t', '2', '--python-exit-code', '1', '-P', tool, '--', out / (w + '-' + suffix + '.json'))

  with ThreadPoolExecutor(2) as e:
    list(e.map(sample, ('Repa', 'Remi')))

  run('node', gesture / 'check_export.mjs', out, out, out / 'native-parity.json')
  run(
    'node', detail / 'check_runtime.mjs', out,
    project / 'public/models/player/canon-studio-v1',
    project / 'assets/player/source/canon-studio-v1',
    out / 'runtime.json', 'stride-v9',
  )
  run('node', detail / 'distance.mjs', out, out / 'distance')
  run('node', detail / 'check_distance.mjs', out, out / 'distance', out / 'distance-qa.json')
  run('node', orbit / 'check_brush.mjs', out, out / 'distance', out / 'brush-runtime.json')
  for source, name in ((out, 'hero'), (out / 'distance', 'distance')):
    run('node', stride / 'check_stride.mjs', source, out / (name + '-stride.json'))
  for w in ('Repa', 'Remi'):
    a = json.loads((out / 'runtime.json').read_text())[w]['validator']
    b = json.loads((out / 'distance-qa.json').read_text())[w]
    assert a['errors'] == a['warnings'] == b['errors'] == b['warnings'] == 0


if __name__ == '__main__':
  verify(Path(sys.argv[1]).resolve(), sys.argv[2])

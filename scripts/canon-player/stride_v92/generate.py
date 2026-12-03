"""Build and verify Stride v9.2 cleanly from canon-polish-v8 without modifying existing files."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import argparse
import json
import math
import shutil
import subprocess
import sys


def refine_wave_blink(perf, morphs, who):
  """Keep eyes bright and open across the Wave greeting peak, blinking naturally on settle-down."""
  key = who + 'Wave'
  rows = perf[key]
  end = rows[-1][0]
  bl = morphs.index('Blink.L')
  br = morphs.index('Blink.R')
  dense = []
  # Ensure smooth keyframe coverage for the settle-down blink window [0.75, 0.91] * end.
  existing_times = [r[0] for r in rows]

  def interp_row(t):
    for i in range(len(rows) - 1):
      t0, v0 = rows[i]
      t1, v1 = rows[i + 1]
      if t0 - 1e-6 <= t <= t1 + 1e-6:
        f = 0.0 if abs(t1 - t0) < 1e-9 else max(0.0, min(1.0, (t - t0) / (t1 - t0)))
        return [v0[k] * (1.0 - f) + v1[k] * f for k in range(len(morphs))]
    return list(rows[-1][1])

  extra = [round(end * p, 5) for p in (0.74, 0.77, 0.80, 0.825, 0.85, 0.88, 0.91)]
  all_times = sorted(set(existing_times + extra))
  for t in all_times:
    vals = interp_row(t)
    phase = t / end
    if 0.74 < phase < 0.91:
      u = (phase - 0.74) / (0.91 - 0.74)
      blink = math.sin(math.pi * u) ** 1.6
    else:
      blink = 0.0
    vals[bl] = round(blink, 6)
    vals[br] = round(blink, 6)
    dense.append([t, vals])
  perf[key] = dense


def main():
  parser = argparse.ArgumentParser(description=__doc__)
  parser.add_argument('output', type=Path)
  parser.add_argument('--blender', default=shutil.which('blender') or '/Applications/Blender.app/Contents/MacOS/Blender')
  args = parser.parse_args()
  out = args.output.resolve()
  if (out / 'Repa.blend').exists() or (out / 'Remi.blend').exists():
    raise FileExistsError(out)
  out.mkdir(exist_ok=True, parents=True)
  here = Path(__file__).resolve().parent
  root = here.parents[2]
  baseline = 'canon-polish-v8'
  source = root / 'assets/player/source' / baseline
  game = root / 'public/models/player' / baseline
  detail = here.parent / 'detail'
  cfg = json.loads((root / 'src/constants/playerStride.json').read_text())

  def run(*cmd):
    subprocess.run(cmd, cwd=root, check=True)

  paint_dir = out / 'paint'
  run(sys.executable, here / 'paint.py', game, paint_dir)

  def build(w):
    run(args.blender, '-b', source / (w + '.blend'), '-t', '3', '--python-exit-code', '1', '-P', here / 'model.py', '--', out, paint_dir)
    run(args.blender, '-b', out / (w + '.blend'), '-t', '3', '--python-exit-code', '1', '-P', detail / 'export_runtime.py', '--', out)
    run('node', here.parent / 'contour/clip-weights.mjs', game, out, w)
    meta = json.loads((out / (w + '-detail.json')).read_text())
    path = out / (w + '-performance.json')
    perf = json.loads(path.read_text())
    for kind in ('Walk', 'Run'):
      keys = perf[w + kind]
      factor = (cfg[kind.lower()]['frames'] / 100) / keys[-1][0]
      for key in keys:
        key[0] *= factor
    refine_wave_blink(perf, meta['morphs'], w)
    path.write_text(json.dumps(perf, separators=(',', ':')))
    run('node', detail / 'performance.mjs', out, w)

  with ThreadPoolExecutor(2) as pool:
    list(pool.map(build, ('Repa', 'Remi')))
  run(sys.executable, here / 'verify.py', out, args.blender)


if __name__ == '__main__':
  main()

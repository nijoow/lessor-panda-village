"""Render Repa and Remi GLBs with the exact stride/render.py shoulders setup in parallel."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import shutil
import subprocess
import sys


def main():
  glb_dir, out_dir = map(lambda p: Path(p).resolve(), sys.argv[1:3])
  blender = shutil.which('blender') or '/Applications/Blender.app/Contents/MacOS/Blender'
  here = Path(__file__).resolve().parent
  render_script = here / 'render.py'
  root = here.parents[2]
  out_dir.mkdir(exist_ok=True, parents=True)

  def shoot(who):
    subprocess.run(
      [blender, '-b', '-t', '4', '--python-exit-code', '1', '-P', str(render_script), '--', str(glb_dir / f'{who}.glb'), str(out_dir), 'shoulders'],
      cwd=root,
      check=True,
    )

  with ThreadPoolExecutor(2) as pool:
    list(pool.map(shoot, ('Repa', 'Remi')))


if __name__ == '__main__':
  main()

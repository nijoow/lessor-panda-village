"""Rebuild and verify both v5 characters in a new folder.

Run with a Python that has Pillow and NumPy installed. The other dependencies
are Blender 5.1 and the project's existing Node packages.
"""
import argparse
from pathlib import Path
import shutil
import subprocess
import sys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--blender", default=shutil.which("blender")
                        or "/Applications/Blender.app/Contents/MacOS/Blender")
    args = parser.parse_args()
    studio = Path(__file__).resolve().parent
    project = studio.parents[2]
    detail = studio.parent / "detail"
    sources = project / "assets/player/source"
    models = project / "public/models/player"
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=False)
    measured, paint, hero = (output / name for name in ("measure", "paint", "hero"))

    def run(*argv):
        subprocess.run(argv, cwd=project, check=True)

    def blender(scene, script, *arguments):
        run(args.blender, "-b", scene, "--python-exit-code", "1", "-P", script, "--", *arguments)

    characters = ("Repa", "Remi")
    for name in characters:
        blender(sources / "canon-round-v4" / f"{name}.blend", studio / "tail_projection.py", measured)
    run(sys.executable, studio / "paint.py", models / "canon-round-v4",
        sources / "canon-studio-v1/masters", measured, paint)
    for name in characters:
        original = sources / "canon-round-v4" / f"{name}.blend"
        blend = hero / f"{name}.blend"
        blender(original, studio / "refine.py", paint, hero)
        blender(blend, detail / "export_runtime.py", hero)
        run("node", studio.parent / "contour/clip-weights.mjs", models / "canon-round-v4", hero, name)
        run("node", detail / "performance.mjs", hero, name)
        blender(blend, detail / "check_face.py", output / f"{name}-face.json")
        blender(blend, studio.parent / "check_source.py", output / f"{name}-body.json")
    run("node", detail / "check_runtime.mjs", hero, models / "canon-studio-v1",
        sources / "canon-studio-v1", output / "runtime.json")
    run("node", detail / "distance.mjs", hero, output / "distance")
    run("node", detail / "check_distance.mjs", hero, output / "distance", output / "distance-qa.json")


if __name__ == "__main__":
    main()

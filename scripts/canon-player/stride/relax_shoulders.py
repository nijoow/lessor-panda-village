"""Sculpt the shoulders of a v9 Blender master. The existing armature and actions stay editable."""
import hashlib
import json
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "polish"))
from model import ring_layout


def ease(low, high, value):
    t = np.clip((value - low) / (high - low), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def section_area(vertices):
    offsets = vertices - vertices.mean(axis=0)
    return np.linalg.norm(np.cross(offsets, np.roll(offsets, -1, axis=0)).sum(axis=0)) / 2


def fit_sleeve_sections(coat, points, shaped, who):
    chart, links = ring_layout(coat)
    area_ratios = []
    socket_ids = []
    # Include the last torso loop, which is shared with the sleeve opening.
    for sign in (-1, 1):
        stations = {}
        for i, (angle, station) in chart.items():
            if sign * points[i, 0] > 0 and station <= 0.71:
                stations.setdefault(station, []).append((angle, i))
        rings = [[i for _, i in sorted(stations[t])] for t in sorted(stations)]
        socket = [next(j for j in links[i] if j not in chart) for i in rings[0]]
        socket_ids.extend(socket)
        rings.insert(0, socket)
        assert all(len(ring) == 30 for ring in rings)
        old_centers = np.array([points[ring].mean(axis=0) for ring in rings])
        new_centers = np.array([shaped[ring].mean(axis=0) for ring in rings])
        socket_base = shaped[socket].copy()
        # Turning distorted rings back into circular sections keeps the padded
        # upper arm full as it takes the new direction under the cheek.
        for j, ring in enumerate(rings[:-1]):
            left, right = max(j - 1, 0), j + 1
            old_axis = Vector(old_centers[right] - old_centers[left]).normalized()
            new_axis = Vector(new_centers[right] - new_centers[left]).normalized()
            rotation = np.array(old_axis.rotation_difference(new_axis).to_matrix())
            radial = points[ring] - old_centers[j]
            section = new_centers[j] + radial @ rotation.T
            blend = ease(0.77, 0.89, points[ring, 2])[:, None]
            shaped[ring] += blend * (section - shaped[ring])
            area_ratios.append(section_area(shaped[ring]) / section_area(points[ring]))
        correction = shaped[socket] - socket_base
        # Fair the same offset into the ribs on the other side of the seam.
        # The continuous surface shares both positions and normals at the join.
        sleeve = set(chart).union(socket)
        for i, p in enumerate(points):
            if i in sleeve or sign * p[0] <= 0.16 or p[2] <= 0.77:
                continue
            distances = np.linalg.norm(points[socket] - p, axis=1)
            nearest = distances.min()
            if nearest >= 0.25:
                continue
            influence = np.exp(-((distances - nearest) / 0.065) ** 2)
            shaped[i] += np.average(correction, axis=0, weights=influence) * (1 - ease(0, 0.25, nearest))
    if who == "Repa":
        # The fuller rib cage touches the medial sleeve during the dance wind-up.
        # Make space on the ribs; keep the shoulder opening and arm sections intact.
        arm_ids = set(chart).union(socket_ids)
        sockets = shaped[socket_ids]
        for i, (x, y, z) in enumerate(shaped):
            if i in arm_ids or z <= 0.77 or abs(x) <= 0.16:
                continue
            flank = np.exp(-((abs(x) - 0.43) / 0.15) ** 2 - ((z - 0.96) / 0.14) ** 2 - ((y - 0.022) / 0.22) ** 4)
            seam = np.linalg.norm(sockets - shaped[i], axis=1).min()
            blend = ease(0.77, 0.855, z) * ease(0.16, 0.28, abs(x)) * ease(0, 0.085, seam)
            shaped[i, 0] -= np.sign(x) * 0.018 * flank * blend
    assert min(area_ratios) > 0.97 and max(area_ratios) < 1.03, area_ratios
    return [round(float(val), 5) for val in (min(area_ratios), max(area_ratios))]


def lower_shoulder_line(coat, who):
    mesh = coat.data
    assert mesh.shape_keys is None, "The v9 coat is an unkeyed continuous surface"
    points = np.empty((len(mesh.vertices), 3), dtype=np.float32)
    mesh.vertices.foreach_get("co", points.ravel())
    x, _, z = points.T
    lateral = np.abs(x)
    # Carry the front, back and socket together. Moving only the outer sleeve
    # would thin the arm and leave a shelf on the torso side of the seam.
    near_neck = ease(0.16, 0.49, lateral)
    above_elbow = ease(0.77, 1.30, z)
    inset = (0.137 if who == "Repa" else 0.131) * near_neck * above_elbow
    settle = (0.057 if who == "Repa" else 0.054) * ease(0.27, 0.70, lateral) * ease(0.79, 1.19, z)
    shaped = points.copy()
    shaped[:, 0] -= np.sign(x) * inset
    shaped[:, 2] -= settle
    area_range = fit_sleeve_sections(coat, points, shaped, who)
    moved = np.max(np.abs(shaped - points), axis=1) > 1e-7
    assert 0 < np.count_nonzero(moved) < len(points) // 2
    assert not np.any(moved & ((z <= 0.77) | (lateral <= 0.16)))
    mesh.vertices.foreach_set("co", shaped.ravel())
    mesh.update()
    return int(np.count_nonzero(moved)), area_range


def main():
    destination = Path(sys.argv[-1]).resolve()
    source = Path(bpy.data.filepath)
    who = source.stem
    assert who in ("Repa", "Remi")
    destination.mkdir(parents=True, exist_ok=True)
    target = destination / source.name
    if target.exists() or target == source:
        raise FileExistsError(target)
    previous = json.loads(source.with_name(who + "-detail.json").read_text())
    source_hash = hashlib.sha256(source.read_bytes()).hexdigest()
    assert source_hash == previous["nativeBlendSHA256"]
    rig = next(obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE")
    coat = next(obj for obj in rig.children if obj.name.startswith("05"))
    moved, area_range = lower_shoulder_line(coat, who)
    rig["publication"] = "Stride v9.1"
    bpy.ops.wm.save_as_mainfile(filepath=str(target))
    metadata = {
        "character": who,
        "sourceV9": source_hash,
        "nativeBlendSHA256": hashlib.sha256(target.read_bytes()).hexdigest(),
        "shoulderVertices": moved,
        "sleeveSectionAreaRatio": area_range,
        "morphs": previous["morphs"],
    }
    (destination / (who + "-detail.json")).write_text(json.dumps(metadata, indent=2) + "\n")


if __name__ == "__main__":
    main()

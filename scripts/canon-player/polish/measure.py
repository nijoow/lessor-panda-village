"""Measure sleeve wind-up, elbow turn, tail bare surface, and back-of-head nape continuity."""
from pathlib import Path
import json
import math
import sys

import bpy
import numpy as np

scene = bpy.context.scene
rig = next(o for o in scene.objects if o.type == 'ARMATURE')
parts = {int(o.name[:2]): o for o in rig.children if o.type == 'MESH'}
head, coat = parts[1], parts[5]
who = rig['character']


def unit(x):
    return x / max(np.linalg.norm(x), 1e-12)


def tilt(a, b):
    return math.degrees(math.acos(np.clip(np.dot(unit(a), unit(b)), -1, 1)))


def rings(mesh, side):
    levels = {}
    for l in mesh.loops:
        p = mesh.vertices[l.vertex_index].co
        u, v = mesh.uv_layers.active.data[l.index].uv
        x, y = 2048 * u, 2048 * (1 - v)
        level = round((y - 774.5) / 373, 3)
        if side * p.x > 0 and 1032 <= x <= 2040 and 774 <= y <= 1148:
            levels.setdefault(level, {})[l.vertex_index] = ((x - 1032.5) / 1007) % 1
    return [(level, [i for i, u in sorted(vertices.items(), key=lambda kv: kv[1])]) for level, vertices in sorted(levels.items()) if .27 <= level <= .953]


def data_ring(pos, group):
    p = pos[group]
    r = p - p.mean(axis=0)
    area = np.cross(r, np.roll(r, -1, axis=0)).sum(axis=0) * .5
    return p.mean(axis=0), unit(area), unit(r[0]), np.linalg.norm(area)


def transported_twist(a, b):
    _, na, ra, _ = a
    _, nb, rb, _ = b
    axis = np.cross(na, nb)
    sn = np.linalg.norm(axis)
    cs = np.dot(na, nb)
    if sn > 1e-7:
        axis /= sn
        ra = ra * cs + np.cross(axis, ra) * sn + axis * np.dot(axis, ra) * (1 - cs)
    return math.degrees(math.atan2(np.dot(nb, np.cross(ra, rb)), np.dot(ra, rb)))


def diff(a, b):
    return (a - b + 180) % 360 - 180


def positions(ob):
    return np.array([v.co[:] for v in ob.data.vertices])


rr = rings(coat.data, 1)
base = positions(coat)
rest = [data_ring(base, ids) for _, ids in rr]


def pose(action, t):
    anim = bpy.data.actions[who + action]
    rig.animation_data.action = anim
    f = anim.frame_range[1] * t
    scene.frame_set(int(f), subframe=f % 1)


def evaluated(ob):
    return positions(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))


report = {}
for kind in ('Idle', 'Walk', 'Run', 'Wave', 'Sit', 'Jump', 'Dance'):
    twist = adjacent = 0
    smallest = largest = 1
    for k in range(49):
        pose(kind, k / 48)
        p = evaluated(coat)
        rows = [data_ring(p, ids) for _, ids in rr]
        turns = [diff(transported_twist(a, b), transported_twist(ra, rb)) for a, b, ra, rb in zip(rows, rows[1:], rest, rest[1:])]
        winding = np.cumsum([0, *turns])
        twist = max(twist, float(np.ptp(winding)))
        adjacent = max(adjacent, max(map(abs, turns)))
        sizes = [q[3] / original[3] for q, original in zip(rows, rest)]
        smallest = min(smallest, min(sizes))
        largest = max(largest, max(sizes))
    report[kind] = {
        'maxWindDegrees': round(twist, 2),
        'maxAdjacentWindDegrees': round(adjacent, 2),
        'minAreaRatio': round(smallest, 4),
        'maxAreaRatio': round(largest, 4),
    }

pos = {t: row[0] for (t, _), row in zip(rr, rest)}
v = pos[.9] - pos[.43]
angle = math.degrees(math.atan2(abs(v[0]), -v[2]))
dirs = [unit((b[0] - a[0])[[0, 2]]) for a, b in zip(rest[1:], rest[2:])]
report['rest'] = {
    'forearmFromVerticalDegrees': round(angle, 2),
    'largestProjectedTurnDegrees': round(max(tilt(a, b) for a, b in zip(dirs, dirs[1:])), 2),
}

tm = parts[7].data
uv = tm.uv_layers.active.data
by_u = {}
for p in tm.polygons:
    if len(p.vertices) != 4:
        continue
    for i, l in zip(p.vertices, p.loop_indices):
        by_u.setdefault(round(uv[l].uv.x, 6), set()).add(i)
tb = positions(parts[7])
sections = [tb[sorted(row)] for _, row in sorted(by_u.items())]
centers = np.array([p.mean(0) for p in sections])
radii = np.array([np.linalg.norm(p - c, axis=1).mean() for p, c in zip(sections, centers)])
tangents = np.diff(centers, axis=0)
report['tail'] = {
    'radiusPeaks': int(np.sum((radii[1:-1] >= radii[:-2]) & (radii[1:-1] > radii[2:]))),
    'maxCenterlineTurnDegrees': round(max(tilt(a, b) for a, b in zip(tangents, tangents[1:])), 2),
}

hb = positions(head)
nape_pts = hb[(hb[:, 2] >= 1.42) & (hb[:, 2] <= 1.50) & (hb[:, 1] > .25) & (np.abs(hb[:, 0]) <= .45)]
# Group into horizontal buckets along X and check adjacent Y step so grid rows are compared cleanly.
nape_pts = nape_pts[np.argsort(nape_pts[:, 0])]
max_nape_step = 0.0
for k in range(len(nape_pts) - 1):
    # Compare vertices on nearly the same latitude row (dz < 0.015).
    for m in range(k + 1, min(len(nape_pts), k + 16)):
        if abs(nape_pts[m, 2] - nape_pts[k, 2]) < 0.015 and abs(nape_pts[m, 0] - nape_pts[k, 0]) < 0.09:
            max_nape_step = max(max_nape_step, float(abs(nape_pts[m, 1] - nape_pts[k, 1])))
report['nape'] = {'napeMaxStepY': round(max_nape_step, 4)}

Path(sys.argv[-1]).write_text(json.dumps(report, indent=2) + '\n')
print(who, report)
if rig.get('publication') in ('Gesture v7', 'Polish v8'):
    assert report['rest']['forearmFromVerticalDegrees'] < 12, report['rest']
    assert report['rest']['largestProjectedTurnDegrees'] < 5, report['rest']
    assert report['Wave']['maxWindDegrees'] < 12 and report['Wave']['maxAdjacentWindDegrees'] < 5, report['Wave']
    assert report['Wave']['minAreaRatio'] > .88, report['Wave']
    assert report['tail']['radiusPeaks'] == 1 and report['tail']['maxCenterlineTurnDegrees'] < 3, report['tail']
if rig.get('publication') == 'Polish v8':
    assert report['nape']['napeMaxStepY'] < 0.042, report['nape']

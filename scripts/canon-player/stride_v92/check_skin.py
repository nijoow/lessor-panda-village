"""Review the complete v9.2 shoulder-to-paw line, bone pivot centering, and rear shoe clearance."""
from pathlib import Path
import json
import sys
import math
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

scene = bpy.context.scene
rig = next(o for o in scene.objects if o.type == 'ARMATURE')
who = rig['character']
parts = {int(o.name[:2]): o for o in rig.children if o.type == 'MESH'}
coat = parts[5]
tail = parts[7]
m = coat.data
uv = m.uv_layers.active.data
rows = {}
for loop in m.loops:
  u, v = uv[loop.index].uv
  i = loop.vertex_index
  if m.vertices[i].co.x > 0 and 1032 <= 2048 * u <= 2040 and 774 <= 2048 * (1 - v) <= 1148:
    t = round((2048 * (1 - v) - 774.5) / 373, 3)
    rows.setdefault(t, set()).add(i)
links = {i: [] for i in range(len(m.vertices))}
for e in m.edges:
  i, j = e.vertices
  links[i].append(j)
  links[j].append(i)
all_arm = set().union(*rows.values())
dock = [next(i for i in links[k] if i not in all_arm) for k in rows[0]]


def center(ids):
  return np.mean([m.vertices[i].co[:] for i in ids], axis=0)


a = center(dock)
r0 = center(rows[0])
b = center(rows[.36])
h = center(rows[.9])
va = h - a
vb = b - a

sh_bone = np.array(rig.data.bones['upper_arm.R'].head_local[:])
pivot_offset = float(np.linalg.norm(sh_bone - r0))

arm = {
  'handForwardOfSocket': round(float(a[1] - h[1]), 4),
  'upperFrontalDepartureDegrees': round(math.degrees(math.atan2(abs(vb[0]), max(1e-5, -vb[2]))), 2),
  'socketToPawFrontDegrees': round(math.degrees(math.atan2(abs(va[0]), -va[2])), 2),
  'shoulderBoneOffsetFromRing0': round(pivot_offset, 4),
}
shoe = [p.vertices[:] for p in m.polygons if max(m.vertices[i].co.z for i in p.vertices) < .205]
counts = {}
for clip in ('Idle', 'Walk', 'Run'):
  action = bpy.data.actions[who + clip]
  rig.animation_data.action = action
  hits = 0
  for k in range(96):
    f = action.frame_range[1] * k / 96
    scene.frame_set(int(f), subframe=f % 1)
    dg = bpy.context.evaluated_depsgraph_get()
    foot = BVHTree.FromPolygons([v.co for v in coat.evaluated_get(dg).data.vertices], shoe)
    hits += bool(foot.overlap(BVHTree.FromObject(tail, dg)))
  counts[clip] = hits

out = {'rest': arm, 'rearFootTailContacts': counts, 'samplesPerClip': 96}
Path(sys.argv[-1]).write_text(json.dumps(out, indent=2) + '\n')
print(who, out)
assert max(counts.values()) == 0, out
assert arm['handForwardOfSocket'] < .135, out
assert arm['socketToPawFrontDegrees'] < 28.0, out
assert arm['shoulderBoneOffsetFromRing0'] < .03, out

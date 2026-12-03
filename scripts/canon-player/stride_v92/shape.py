"""Sculpt v9.2 lowered shoulders, faired armpits, centered arm pivots, and tucked palms from v8."""
import math
from pathlib import Path
import sys
import numpy as np
from mathutils import Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE))
from pads import rebuild_cushions
sys.path.insert(0, str(ROOT / 'polish'))
from model import LEVELS, assign, ring_layout, smooth

PALM = .332


def ease(low, high, value):
  t = np.clip((value - low) / (high - low), 0.0, 1.0)
  return t * t * (3.0 - 2.0 * t)


def section_area(vertices):
  offsets = vertices - vertices.mean(axis=0)
  return np.linalg.norm(np.cross(offsets, np.roll(offsets, -1, axis=0)).sum(axis=0)) / 2


def arm_spine(t, remi):
  points = np.array([
    [.572, .009, 1.147],
    [.668, .055, .970],
    [.735, .037, .711],
    [.707, -.087, .495],
  ])
  if remi:
    points[:, 0] -= [.014, .015, .017, .019]
    points[:, 2] += [.002, .012, .029, .037]
  a, b, c, d = points
  return (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d


def arm_section(t, u, remi):
  center = arm_spine(t, remi)
  axis = arm_spine(t + .0001, remi) - arm_spine(t - .0001, remi)
  axis /= np.linalg.norm(axis)
  side = np.array([1., 0., 0.]) - axis * axis[0]
  side /= np.linalg.norm(side)
  depth = np.cross(side, axis)
  stations = [0, .12, .27, .43, .54, .66, .76, .84, .9, .953, .986, 1]
  radii = [.144, .149, .149, .144, .138, .132, .141, .150, .141, .114, .068, 0]
  radius = np.interp(t, stations, radii) * (.966 if remi else 1)
  theta = u * math.tau
  x, y = math.cos(theta), math.sin(theta)
  pinch = .15 * smooth(.23, .68, t) * max(-x, 0) ** 2
  return center + radius * ((x + pinch) * side + 1.09 * y * depth)


def lower_and_fair_shoulders(coat, points, who):
  """Apply the v9.1 lowered shoulder contour and fair the inner-front armpit crease."""
  chart, links = ring_layout(coat)
  x, _, z = points.T
  lateral = np.abs(x)
  near_neck = ease(0.16, 0.49, lateral)
  above_elbow = ease(0.72, 1.30, z)
  inset = (0.137 if who == 'Repa' else 0.131) * near_neck * above_elbow
  settle = (0.057 if who == 'Repa' else 0.054) * ease(0.27, 0.70, lateral) * ease(0.76, 1.19, z)
  shaped = points.copy()
  shaped[:, 0] -= np.sign(x) * inset
  shaped[:, 2] -= settle

  area_ratios = []
  socket_ids = []
  side_rings = {}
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
    side_rings[sign] = rings
    old_centers = np.array([points[ring].mean(axis=0) for ring in rings])
    new_centers = np.array([shaped[ring].mean(axis=0) for ring in rings])
    socket_base = shaped[socket].copy()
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

  if who == 'Repa':
    arm_ids = set(chart).union(socket_ids)
    sockets = shaped[socket_ids]
    for i, (px, py, pz) in enumerate(shaped):
      if i in arm_ids or pz <= 0.77 or abs(px) <= 0.16:
        continue
      flank = np.exp(-((abs(px) - 0.43) / 0.15) ** 2 - ((pz - 0.96) / 0.14) ** 2 - ((py - 0.022) / 0.22) ** 4)
      seam = np.linalg.norm(sockets - shaped[i], axis=1).min()
      blend = ease(0.77, 0.855, pz) * ease(0.16, 0.28, abs(px)) * ease(0, 0.085, seam)
      shaped[i, 0] -= np.sign(px) * 0.016 * flank * blend

  # Fair the sharp anterior-medial armpit V-crease without touching the outer shoulder silhouette.
  pos_Side = side_rings[1]
  ring_z = np.array([shaped[r].mean(axis=0)[2] for r in pos_Side])
  ring_x = np.array([abs(shaped[r].mean(axis=0)[0]) for r in pos_Side])
  order = np.argsort(ring_z)
  ring_z, ring_x = ring_z[order], ring_x[order]

  sockets_pos = shaped[socket_ids]
  armpit_weights = {}
  for i, (px, py, pz) in enumerate(shaped):
    if not (0.70 < pz < 1.14 and abs(px) > 0.19):
      continue
    d_seam = float(np.linalg.norm(sockets_pos - shaped[i], axis=1).min())
    if d_seam >= 0.22:
      continue
    cx = float(np.interp(pz, ring_z, ring_x))
    w_seam = float(1.0 - ease(0.0, 0.22, d_seam))
    w_z = float(ease(0.70, 0.79, pz) * (1.0 - ease(1.04, 1.14, pz)))
    w_front = float(1.0 - ease(0.01, 0.14, py))
    # On the front chest/sleeve face (py < -0.05), fair across the diagonal seam up to cx + 0.10;
    # near the lateral horizon (py >= -0.05), stay strictly inside cx so the outer silhouette is untouched.
    front_face = float(1.0 - ease(-0.09, -0.02, py))
    max_dx = -0.01 + 0.12 * front_face
    w_inner = float(1.0 - ease(max_dx - 0.05, max_dx + 0.03, abs(px) - cx))
    w = w_seam * w_z * w_front * w_inner
    if w > 1e-4 and links[i]:
      armpit_weights[i] = w

  ref_pts = shaped.copy()
  for _ in range(26):
    nxt = shaped.copy()
    for i, w in armpit_weights.items():
      nbrs = links[i]
      inv_len = 1.0 / np.maximum(0.012, np.linalg.norm(ref_pts[nbrs] - ref_pts[i], axis=1))
      inv_len /= inv_len.sum()
      avg = inv_len @ shaped[nbrs]
      nxt[i] = shaped[i] + 0.54 * w * (avg - shaped[i])
    shaped = nxt

  assert min(area_ratios) > 0.96, area_ratios
  return shaped, armpit_weights


def refit(coat, rig, remi):
  who = 'Remi' if remi else 'Repa'
  mesh = coat.data
  chart, links = ring_layout(coat)
  coords = np.array([v.co[:] for v in mesh.vertices])
  new = coords.copy()
  side_rows = {}
  side_sockets = {}
  side_caps = {}

  for name, sg in [('R', 1), ('L', -1)]:
    rows = {
      t: sorted(
        (i for i, (_, ring) in chart.items() if ring == t and coords[i, 0] * sg > 0),
        key=lambda i: chart[i][0],
      )
      for t in LEVELS
    }
    assert all(len(row) == 30 for row in rows.values())
    dock = {i: next(j for j in links[i] if j not in chart) for i in rows[0]}
    socket = list(dock.values())
    side_rows[(name, sg)] = (rows, dock)
    side_sockets[name] = socket
    old = coords[socket]
    points = []
    for i in rows[0]:
      p = arm_section(0, chart[i][0], remi)
      p[0] *= sg
      points.append(p)
    correction = np.asarray(points) - old
    for i, (x, y, z) in enumerate(coords):
      if sg * x < .19 or i in chart:
        continue
      if i in socket:
        new[i] = points[socket.index(i)]
        continue
      distances = np.linalg.norm(old - coords[i], axis=1)
      closest = distances.min()
      if closest < .33:
        field = np.exp(-((distances - closest) / .072) ** 2)
        new[i] += np.average(correction, axis=0, weights=field) * (1 - smooth(0, .33, closest))

    for t in LEVELS:
      longitudinal = .041 + .959 * t
      for k, i in enumerate(rows[t]):
        p = arm_section(longitudinal, chart[i][0], remi)
        p[0] *= sg
        new[i] = p

    cap = next(i for i, (_, t) in chart.items() if t > .99 and coords[i, 0] * sg > 0)
    side_caps[name] = cap
    tip = arm_spine(1, remi)
    tip[0] *= sg
    new[cap] = tip

    # Shallow side seat for the hanging forearm/hand; taper smoothly below the armpit
    # so the upper ribcage is not double-indented when shoulders are lowered.
    ztable = np.linspace(0, 1, 101)
    centers = np.array([arm_spine(t, remi) for t in ztable])
    for i, (x, y, z) in enumerate(new):
      if i in chart or i in socket or sg * x < .39 or not .40 < z < .98:
        continue
      t = np.interp(z, centers[::-1, 2], ztable[::-1])
      c = arm_spine(t, remi)
      rx = np.interp(t, [0, .5, .7, .84, .94, 1], [.15, .145, .14, .151, .124, .05])
      dy = (y - c[1]) / (1.19 * rx)
      if abs(dy) >= 1.42:
        continue
      limit = c[0] - .91 * rx * math.sqrt(max(0., 1. - min(abs(dy), .97) ** 2)) - .034
      weight = (1 - smooth(1.0, 1.42, abs(dy))) * smooth(.40, .50, z) * (1 - smooth(.80, .98, z))
      new[i, 0] -= sg * max(0., abs(x) - limit) * weight

  # Lower the shoulder contour and fair the armpit BEFORE computing bone pivots and weights.
  shaped, armpit_weights = lower_and_fair_shoulders(coat, new, who)

  # Assign clean sleeve and torso weights on the lowered geometry.
  for (name, sg), (rows, dock) in side_rows.items():
    for t in LEVELS:
      for k, i in enumerate(rows[t]):
        hand = smooth(.48, .65, t)
        elbow = smooth(.08, .70, t)
        w = {
          'upper_arm.' + name: (1 - elbow) ** 2 * (1 - hand),
          'elbow_roll.' + name: 2 * elbow * (1 - elbow) * (1 - hand),
          'forearm.' + name: elbow ** 2 * (1 - hand),
          'paw.' + name: hand,
        }
        if t < .36:
          root = dock[rows[0][k]]
          spine = smooth(.76, 1.14, shaped[root, 2])
          host = {'spine': spine, 'pelvis': 1 - spine}
          blend = {0: .18, .08: .45, .17: .72, .27: .93}[t]
          clav = .40 * (1 - t / .36)
          clav = min(clav, w['upper_arm.' + name])
          w['upper_arm.' + name] -= clav
          w['clavicle.' + name] = clav
          w = {g: blend * val for g, val in w.items()}
          for g, val in host.items():
            w[g] = w.get(g, 0) + (1 - blend) * val
        assign(coat, i, w)

  for v in mesh.vertices:
    if v.index in chart:
      continue
    px, _, pz = shaped[v.index]
    if abs(px) > .24 and .78 < pz < 1.30 and all(coat.vertex_groups[g.group].name in ('spine', 'pelvis') for g in v.groups):
      spine = smooth(.76, 1.14, pz)
      assign(coat, v.index, {'spine': spine, 'pelvis': 1 - spine})

  # Gently diffuse skin weights across the armpit seam so motion never creases at the socket.
  if armpit_weights:
    group_names = [g.name for g in coat.vertex_groups]
    arm_Allow = set(armpit_weights.keys())
    groups = sorted({g.group for i in arm_Allow for g in mesh.vertices[i].groups})
    col = {g: j for j, g in enumerate(groups)}
    wmat = np.zeros((len(mesh.vertices), len(groups)))
    for v in mesh.vertices:
      for g in v.groups:
        if g.group in col:
          wmat[v.index, col[g.group]] = g.weight
    for _ in range(6):
      nxt = wmat.copy()
      for i, falloff in armpit_weights.items():
        nbrs = links[i]
        inv_len = 1.0 / np.maximum(0.012, np.linalg.norm(shaped[nbrs] - shaped[i], axis=1))
        inv_len /= inv_len.sum()
        nxt[i] += 0.45 * falloff * (inv_len @ wmat[nbrs] - wmat[i])
      wmat = nxt
    for i in arm_Allow:
      assign(coat, i, {group_names[g]: wmat[i, j] for j, g in enumerate(groups) if wmat[i, j] > 1e-7})

  # Compute armature bone pivots directly along the lowered, faired sleeve ring centers!
  joints = {}
  stations = np.array([0.0] + [.041 + .959 * t for t in LEVELS] + [1.0])
  for (name, _), (rows, _) in side_rows.items():
    socket = side_sockets[name]
    cap = side_caps[name]
    centers = np.vstack([
      shaped[socket].mean(axis=0),
      *[shaped[rows[t]].mean(axis=0) for t in LEVELS],
      shaped[cap],
    ])

    def joint_at(s):
      return Vector([float(np.interp(s, stations, centers[:, axis])) for axis in range(3)])

    sh = joint_at(.025)
    el = joint_at(.457)
    wr = joint_at(.723)
    tip = joint_at(1.0)
    joints.update({
      'clavicle.' + name: (rig.data.bones['clavicle.' + name].head_local.copy(), sh),
      'upper_arm.' + name: (sh, el),
      'forearm.' + name: (el, wr),
      'elbow_roll.' + name: (el, el.lerp(wr, .40)),
      'paw.' + name: (wr, tip),
    })

  mesh.vertices.foreach_set('co', shaped.astype(np.float32).ravel())
  mesh.update()
  return joints


def coat_bones(coat, rig):
  """A calf volume per leg lets the knee read through fur without moving the belly."""
  for side in ('L', 'R'):
    root = coat.vertex_groups['haunch.' + side]
    calf = coat.vertex_groups.new(name='calf_coat.' + side)
    for v in coat.data.vertices:
      z = v.co.z
      if not .16 < z < .46:
        continue
      w = next((g.weight for g in v.groups if g.group == root.index), 0.)
      share = .67 * smooth(.16, .23, z) * (1 - smooth(.27, .46, z))
      if w * share < .002:
        continue
      groups = {coat.vertex_groups[g.group].name: g.weight for g in v.groups}
      groups[root.name] = w * (1 - share)
      groups[calf.name] = w * share
      assign(coat, v.index, groups)


def soften_haunch(coat):
  """Fair the belly-to-thigh junction where the two leg lofts meet."""
  import bmesh
  mesh = coat.data
  group_names = [g.name for g in coat.vertex_groups]

  def is_leg(vertex):
    return not any(
      group_names[g.group].startswith(('clavicle', 'upper_arm', 'forearm', 'elbow_roll', 'paw')) and g.weight > .0001
      for g in vertex.groups
    )

  allowed = {v.index for v in mesh.vertices if .158 < v.co.z < .795 and abs(v.co.x) > .14 and is_leg(v)}
  bm = bmesh.new()
  bm.from_mesh(mesh)
  bm.verts.ensure_lookup_table()
  bm.verts.index_update()
  edges = [e for e in bm.edges if all(v.index in allowed for v in e.verts)]
  bmesh.ops.subdivide_edges(bm, edges=edges, cuts=1, use_grid_fill=True)
  bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
  bm.to_mesh(mesh)
  bm.free()
  mesh.update()
  pts = np.array([v.co[:] for v in mesh.vertices])
  n = len(pts)
  adjacency = [set() for _ in range(n)]
  for e in mesh.edges:
    a, b = e.vertices
    adjacency[a].add(b)
    adjacency[b].add(a)
  editable = {
    v.index: smooth(.14, .29, abs(v.co.x)) * smooth(.163, .26, v.co.z) * (1 - smooth(.62, .795, v.co.z))
    for v in mesh.vertices if .163 < v.co.z < .795 and is_leg(v)
  }
  groups = sorted({g.group for i in editable for g in mesh.vertices[i].groups})
  column = {g: j for j, g in enumerate(groups)}
  weights = np.zeros((n, len(groups)))
  for v in mesh.vertices:
    for g in v.groups:
      if g.group in column:
        weights[v.index, column[g.group]] = g.weight
  original = pts.copy()
  for iteration in range(14):
    next_weights = weights.copy()
    next_pts = pts.copy()
    for i, falloff in editable.items():
      if not adjacency[i]:
        continue
      ids = list(adjacency[i])
      influence = 1 / np.maximum(.012, np.linalg.norm(original[ids] - original[i], axis=1))
      influence /= sum(influence)
      next_weights[i] += .68 * falloff * (influence @ weights[ids] - weights[i])
      if iteration < 7:
        next_pts[i] += .48 * falloff * (influence @ pts[ids] - pts[i])
    weights = next_weights
    pts = next_pts
  for i in editable:
    assign(coat, i, {group_names[g]: weights[i, j] for j, g in enumerate(groups) if weights[i, j] > 1e-7})
  mesh.vertices.foreach_set('co', pts.astype(np.float32).ravel())
  mesh.update()

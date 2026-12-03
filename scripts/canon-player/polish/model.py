"""Polish v8: fix back-of-head nape dimples, soften shoulder/elbow curves, tuck idle palms inward."""
from pathlib import Path
import hashlib
import json
import math
import sys

import bpy
import numpy as np
from mathutils import Vector, Quaternion

sys.dont_write_bytecode = True
here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent / 'turntable'))
from pads import rebuild_cushions

LEVELS = [0, .08, .17, .27, .36, .43, .50, .58, .65, .71, .77, .84, .90, .953, .986]
PALM_U = .340
CHAINS = ('clavicle', 'upper_arm', 'forearm', 'elbow_roll', 'paw')


def smooth(a, b, x):
    u = min(1., max(0., (x - a) / (b - a)))
    return u * u * (3. - 2. * u)


def mix(a, b, t):
    return a * (1. - t) + b * t


def cubic(a, b, c, d, t):
    return a * (1 - t) ** 3 + 3 * b * (1 - t) ** 2 * t + 3 * c * (1 - t) * t * t + d * t ** 3


def normalized(a):
    return a / np.linalg.norm(a)


def assign(ob, i, weights):
    for g in [g.group for g in ob.data.vertices[i].groups]:
        ob.vertex_groups[g].remove([i])
    top = sorted(((n, w) for n, w in weights.items() if w > 1e-8), key=lambda item: -item[1])[:4]
    total = sum(w for _, w in top)
    for name, w in top:
        ob.vertex_groups[name].add([i], w / total, 'REPLACE')


def fix_nape(head, remi):
    """Smooth the back-of-head nape cliff and plateau across all shape keys."""
    mesh = head.data
    keys = mesh.shape_keys.key_blocks
    base = np.empty(len(keys[0].data) * 3, dtype=np.float32)
    keys[0].data.foreach_get('co', base)
    base = base.reshape(-1, 3)

    tags = head['sculpt_parts'].split(' | ')
    part = mesh.attributes['sculpt_part'].data
    skin_polys = [p for p in mesh.polygons if tags[part[p.index].value] in ('coat', 'crown')]
    skin_verts = {i for p in skin_polys for i in p.vertices}

    adj = {i: set() for i in skin_verts}
    for p in skin_polys:
        vs = p.vertices
        n = len(vs)
        for k in range(n):
            a, b = vs[k], vs[(k + 1) % n]
            adj[a].add(b)
            adj[b].add(a)

    normals = [n.vector.copy() for n in mesh.corner_normals]
    centerx = .042 if remi else 0.0
    weights = {}
    for i in skin_verts:
        x, y, z = map(float, base[i])
        xx = x - centerx
        w = smooth(.24, .44, y) * smooth(1.18, 1.28, z) * (1. - smooth(1.72, 1.92, z)) * (1. - smooth(.38, .54, abs(xx)))
        if w > 1e-5 and adj[i]:
            weights[i] = w

    cur = base.copy()
    for _ in range(36):
        nxt = cur.copy()
        for i, w in weights.items():
            nbrs = list(adj[i])
            avg_y = sum(float(cur[j, 1]) for j in nbrs) / len(nbrs)
            avg_z = sum(float(cur[j, 2]) for j in nbrs) / len(nbrs)
            nxt[i, 1] = cur[i, 1] + 0.50 * w * (avg_y - cur[i, 1])
            nxt[i, 2] = cur[i, 2] + 0.25 * w * (avg_z - cur[i, 2])
        cur = nxt

    offsets = cur - base
    for key in keys:
        kco = np.empty(len(key.data) * 3, dtype=np.float32)
        key.data.foreach_get('co', kco)
        key.data.foreach_set('co', np.ascontiguousarray(kco.reshape(-1, 3) + offsets, dtype=np.float32).ravel())
    mesh.vertices.foreach_set('co', np.ascontiguousarray(cur, dtype=np.float32).ravel())
    mesh.update()

    # Keep surrounding v6 split normals and cleanly refresh normals on the smoothed nape.
    result = []
    for loop in mesh.loops:
        i = loop.vertex_index
        w = weights.get(i, 0.0)
        if w > 1e-5:
            result.append(normals[loop.index].lerp(mesh.vertices[i].normal, min(1.0, w * 1.5)).normalized())
        else:
            result.append(normals[loop.index])
    mesh.normals_split_custom_set(result)


def ring_layout(coat):
    mesh = coat.data
    chart = {}
    for l in mesh.loops:
        u, v = mesh.uv_layers.active.data[l.index].uv
        x, y = u * 2048, (1 - v) * 2048
        if 1032 <= x <= 2040 and 774 <= y <= 1148:
            chart[l.vertex_index] = (((x - 1032.5) / 1007) % 1, round((y - 774.5) / 373, 3))
    links = {v.index: [] for v in mesh.vertices}
    for e in mesh.edges:
        i, j = e.vertices
        links[i].append(j)
        links[j].append(i)
    return chart, links


def center(t, remi):
    a, b, c, d = np.array([[.576, -.102, 1.149], [.665, -.173, 1.038],
                           [.709, -.286, .726], [.719, -.320, .458]], float)
    if remi:
        a[0] -= .015
        b[0] -= .017
        c[0] -= .018
        d[0] -= .018
        c[2] += .032
        d[2] += .046
    return cubic(a, b, c, d, t)


def section(t, u, remi):
    p = center(t, remi)
    axis = normalized(center(t + .0001, remi) - center(t - .0001, remi))
    ex = normalized(np.array([1., 0, 0]) - axis * axis[0])
    ey = normalized(np.cross(ex, axis))
    size = (.962 if remi else 1.)
    stations = [.0, .20, .36, .48, .61, .71, .80, .865, .90, .953, .986, 1.]
    radii = [.164, .164, .152, .143, .139, .144, .154, .155, .147, .112, .064, .0001]
    rx = np.interp(t, stations, radii) * size
    ry = rx * (1.085 + .055 * smooth(.55, .8, t))
    a = math.tau * u
    round_section = ex * (rx * math.cos(a)) + ey * (ry * math.sin(a))
    q = math.tau * (u - PALM_U)

    def power(x):
        return math.copysign(abs(x) ** .72, x)

    inner = ex * math.cos(math.tau * PALM_U) + ey * math.sin(math.tau * PALM_U)
    across = -ex * math.sin(math.tau * PALM_U) + ey * math.cos(math.tau * PALM_U)
    palm = inner * (rx * .88 * power(math.cos(q))) + across * (ry * power(math.sin(q)))
    return p + mix(round_section, palm, smooth(.47, .77, t))


def arms(coat, remi):
    mesh = coat.data
    chart, edges = ring_layout(coat)
    for v in mesh.vertices:
        if v.index in chart:
            continue
        x, y, z = v.co
        s = 1 if x > 0 else -1
        mask = smooth(.21, .39, abs(x)) * math.exp(-((y - .015) / .37) ** 4)
        socket = mask * smooth(.79, .94, z) * (1 - smooth(1.30, 1.36, z))
        v.co.x += s * (socket * (.059 + .34 * (z - 1.09)) - .057 * mask * math.exp(-((z - .75) / .137) ** 2))
        v.co.y -= .051 * socket
    scales = {}
    for suffix, s in [('R', 1), ('L', -1)]:
        row = {t: sorted([i for i, (_, l) in chart.items() if l == t and mesh.vertices[i].co.x * s > 0], key=lambda i: chart[i][0]) for t in LEVELS}
        assert all(len(g) == 30 for g in row.values())
        slots = {i: next(j for j in edges[i] if j not in chart) for i in row[0]}
        boundary = {}
        originals = {i: np.array(mesh.vertices[i].co) for i in slots.values()}
        for i, j in slots.items():
            ang = math.tau * chart[i][0]
            desired = np.array([.474 + .085 * math.cos(ang), -.065 + .175 * math.sin(ang), 1.097 + .141 * math.cos(ang)])
            desired[0] *= s
            boundary[j] = desired - originals[j]
        for v in mesh.vertices:
            if v.index in chart or s * v.co.x < .20:
                continue
            if v.index in boundary:
                v.co += Vector(boundary[v.index])
                continue
            loc = np.array(v.co)
            near = [(np.linalg.norm(loc - q), j) for j, q in originals.items()]
            dist = min(d for d, _ in near)
            if dist >= .205:
                continue
            weights = np.array([math.exp(-((d - dist) / .068) ** 2) for d, _ in near])
            drift = sum((boundary[j] * weight for weight, (_, j) in zip(weights, near)), np.zeros(3))
            v.co += Vector(drift / weights.sum() * (1 - smooth(0, .205, dist)))
        for t in LEVELS:
            for k, i in enumerate(row[t]):
                u = chart[i][0]
                if t < .36:
                    j = slots[row[0][k]]
                    start = np.array(mesh.vertices[j].co)
                    start[0] *= s
                    end = section(.36, u, remi)
                    upper = .5 + .5 * math.cos(math.tau * u)
                    top = smooth(.55, 1., upper)
                    c1 = start + np.array([.052 + .030 * upper - .016 * top, -.019, -.044 + .021 * upper - .016 * top])
                    slope = (section(.362, u, remi) - section(.358, u, remi)) / .004
                    p = cubic(start, c1, end - .103 * slope, end, {0: .13, .08: .34, .17: .55, .27: .79}[t])
                else:
                    p = section(t, u, remi)
                p[0] *= s
                mesh.vertices[i].co = p
                h = smooth(.505, .651, t)
                b1 = smooth(.28, .50, t)
                b2 = smooth(.37, .58, t)
                armw = {
                    'upper_arm.' + suffix: 1. - b1,
                    'elbow_roll.' + suffix: max(0.0, b1 - b2),
                    'forearm.' + suffix: b2 * (1. - h),
                    'paw.' + suffix: h,
                }
                if t < .36:
                    j = slots[row[0][k]]
                    host = {coat.vertex_groups[g.group].name: g.weight for g in mesh.vertices[j].groups}
                    socket_blend = {0: .17, .08: .41, .17: .70, .27: .92}[t]
                    w = {n: v * (1 - socket_blend) for n, v in host.items()}
                    clav = .4 * (1 - t / .36)
                    armw['clavicle.' + suffix] = clav
                    armw['upper_arm.' + suffix] = max(0., armw['upper_arm.' + suffix] - clav)
                    for n, v in armw.items():
                        w[n] = w.get(n, 0) + v * socket_blend
                else:
                    w = armw
                assign(coat, i, w)
        cap = next(i for i, (_, v) in chart.items() if v > .99 and mesh.vertices[i].co.x * s > 0)
        pos = center(1, remi)
        pos[0] *= s
        mesh.vertices[cap].co = pos
        assign(coat, cap, {'paw.' + suffix: 1.})

        def point(t):
            p = center(t, remi)
            p[0] *= s
            return Vector(p)

        sh = Vector((s * (.558 if not remi else .547), -.094, 1.147))
        el, wr, tip = point(.443), point(.71), point(1)
        scales.update({
            'clavicle.' + suffix: (Vector((s * .245, -.005, 1.175)), sh),
            'upper_arm.' + suffix: (sh, el),
            'forearm.' + suffix: (el, wr),
            'elbow_roll.' + suffix: (el, el.lerp(wr, .4)),
            'paw.' + suffix: (wr, tip),
        })
    mesh.update()
    return scales


def brush(ob, remi):
    mesh = ob.data
    uv = mesh.uv_layers.active.data
    stations = {}
    for p in mesh.polygons:
        if len(p.vertices) != 4:
            continue
        for i, k in zip(p.vertices, p.loop_indices):
            stations.setdefault(round(uv[k].uv.x, 6), set()).add(i)
    rings = [sorted(v) for _, v in sorted(stations.items())]
    assert len(rings) == 69 and all(len(g) == 48 for g in rings)
    controls = np.array([[.14, .275, .619], [.57, .58, .505], [1.185, 1.065, .735], [1.49, 1.31, 1.29]])
    if remi:
        controls[:, 0] *= .986
        controls[:, 1] *= 1.015

    def axis(t):
        a, b, c, d = controls
        return normalized(3 * ((1 - t) ** 2 * (b - a) + 2 * (1 - t) * t * (c - b) + t * t * (d - c)))

    def pos(t):
        return cubic(*controls, t)

    tvals = .5 * (1 - np.cos(np.linspace(.04, math.pi - .009, len(rings))))
    cap_ids = set(range(len(mesh.vertices))) - set(i for row in rings for i in row)
    rootcap = min(cap_ids, key=lambda i: mesh.vertices[i].co.x)
    tipcap = next(i for i in cap_ids if i != rootcap)
    frame_y = normalized(np.array([0., 1., 0.]) - axis(0) * axis(0)[1])
    last = Vector(axis(0))
    ring_t = {}
    for t, row in zip(tvals, rings):
        direction = Vector(axis(t))
        frame_y = np.array(last.rotation_difference(direction) @ Vector(frame_y))
        frame_x = normalized(np.cross(frame_y, np.array(direction)))
        last = direction
        radius = .840 * math.sqrt((t + .052) * (1 - t)) * (.83 + .53 * t)
        marks = [-.08, .095, .303, .522, .736, .947]
        bones = ['pelvis'] + [f'tail.{j:02}' for j in range(1, 6)]
        j = max(0, min(4, np.searchsorted(marks, t) - 1))
        w = smooth(marks[j], marks[j + 1], t)
        for k, i in enumerate(row):
            a = math.tau * k / len(row)
            mesh.vertices[i].co = pos(t) + radius * (frame_y * .95 * math.cos(a) + frame_x * math.sin(a))
            assign(ob, i, {bones[j]: 1 - w, bones[j + 1]: w})
            ring_t[i] = float(t)
    mesh.vertices[rootcap].co = pos(0) - axis(0) * .016
    mesh.vertices[tipcap].co = pos(1)
    ring_t[rootcap] = 0.
    ring_t[tipcap] = 1.
    for p in mesh.polygons:
        for i, k in zip(p.vertices, p.loop_indices):
            uv[k].uv.x = (975.5 + 1064 * ring_t[i]) / 2048
    mesh.update()


def pose_samples(rig):
    names = [n for n in rig.pose.bones.keys() if n.rsplit('.', 1)[0] in CHAINS] + ['spine']
    actions = {}
    for clip in ('Idle', 'Walk', 'Run', 'Jump', 'SitDown', 'Sit', 'StandUp', 'Wave', 'Dance'):
        action = bpy.data.actions[rig['character'] + clip]
        rig.animation_data.action = action
        end = int(action.frame_range[1])
        frames = sorted(set([*range(0, end + 1, 1 if clip in ('Walk', 'Run') else 4), end]))
        rows = []
        for f in frames:
            bpy.context.scene.frame_set(f)
            delta = {}
            for n in names:
                pb = rig.pose.bones[n]
                delta[n] = pb.matrix.to_quaternion() @ pb.bone.matrix_local.to_quaternion().inverted()
            slide = {s: rig.data.bones['clavicle.' + s].matrix_local.to_quaternion() @ rig.pose.bones['clavicle.' + s].location for s in ('L', 'R')}
            rows.append((f, delta, slide))
        actions[clip] = (action, rows)
    rig.animation_data.action = None
    return actions


def rebind(rig, axes, actions):
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    for name, (head, tip) in axes.items():
        bone = rig.data.edit_bones[name]
        bone.head = head
        bone.tail = tip
    bpy.ops.object.mode_set(mode='OBJECT')
    for clip, (action, rows) in actions.items():
        rig.animation_data.action = action
        last = {}
        for f, delta, slide in rows:
            phase = f / max(1, rows[-1][0])
            remi = rig['character'] == 'Remi'
            for side, sign in [('R', 1), ('L', -1)]:
                if clip in ('Walk', 'Run'):
                    slide[side] += Vector((sign * (.022 if remi else .020), -.029 if remi else 0., 0))
                elif remi and clip in ('SitDown', 'Sit', 'StandUp'):
                    amount = 1. if clip == 'Sit' else smooth(0, 1, phase if clip == 'SitDown' else 1 - phase)
                    slide[side] += Vector((sign * .033 * amount, 0, 0))
            if clip == 'Run':
                for side in ('L', 'R'):
                    ua = delta['upper_arm.' + side]
                    fa = delta['forearm.' + side]
                    pw = delta['paw.' + side]
                    wrist_rel = fa.inverted() @ pw
                    fa_relaxed = fa.slerp(ua, .12)
                    delta['forearm.' + side] = fa_relaxed
                    delta['elbow_roll.' + side] = ua.slerp(fa_relaxed, .50)
                    delta['paw.' + side] = fa_relaxed @ wrist_rel
            if clip == 'Wave':
                h = smooth(0, .23, phase) * (1 - smooth(.76, 1, phase))
                beat = math.sin(math.tau * (phase - .24) * 2.65)
                swing = Vector((-.748, -.664, 0)).normalized()

                def sweep(deg):
                    return Quaternion(swing, math.radians(deg * h))

                spine = delta['spine']
                # Distributed subtle axial supination compensates for the tucked-in PALM_U=0.370.
                def twist(deg):
                    ax = rig.data.bones['forearm.R'].matrix_local.to_quaternion() @ Vector((0, 1, 0))
                    return Quaternion(ax.normalized(), math.radians(deg * h))

                delta['clavicle.R'] = spine @ sweep(9)
                delta['upper_arm.R'] = spine @ sweep(58 + 2 * beat) @ twist(1)
                delta['forearm.R'] = spine @ sweep(111 + 6 * beat) @ twist(2)
                delta['elbow_roll.R'] = delta['upper_arm.R'].slerp(delta['forearm.R'], .50)
                delta['paw.R'] = spine @ sweep(125 + 11 * beat) @ twist(3)
                slide['R'] += Vector((.065 * h, -.079 * h, .003 * h))
            for n in axes:
                pb = rig.pose.bones[n]
                bind = pb.bone.matrix_local.to_quaternion()
                parent = delta[pb.parent.name]
                q = bind.inverted() @ parent.inverted() @ delta[n] @ bind
                q.normalize()
                if n in last:
                    q.make_compatible(last[n])
                last[n] = q.copy()
                pb.rotation_quaternion = q
                pb.keyframe_insert(data_path='rotation_quaternion', frame=f, group=n)
                if n.startswith('clavicle'):
                    pb.location = bind.inverted() @ slide[n[-1]]
                    pb.keyframe_insert(data_path='location', frame=f, group=n)
    rig.animation_data.action = actions['Idle'][0]
    bpy.context.scene.frame_set(0)


def main():
    out, paint = map(lambda p: Path(p).resolve(), sys.argv[sys.argv.index('--') + 1:])
    rig = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
    who = rig['character']
    original = Path(bpy.data.filepath)
    meta = json.loads(original.with_name(who + '-detail.json').read_text())
    source = hashlib.sha256(original.read_bytes()).hexdigest()
    assert source == meta['nativeBlendSHA256']
    out.mkdir(parents=True, exist_ok=True)
    dest = out / (who + '.blend')
    if dest.exists():
        raise FileExistsError(dest)
    parts = {int(o.name[:2]): o for o in rig.children if o.type == 'MESH'}
    fix_nape(parts[1], who == 'Remi')
    clips = pose_samples(rig)
    axes = arms(parts[5], who == 'Remi')
    brush(parts[7], who == 'Remi')
    rebuild_cushions(parts[5], parts[8], rig, who == 'Remi', palm_u=PALM_U)
    rebind(rig, axes, clips)
    for node in parts[5].data.materials[0].node_tree.nodes:
        if node.type != 'TEX_IMAGE' or not node.image:
            continue
        old = node.image
        kind = next(k for k in ('color', 'normal', 'orm') if k in old.name.lower())
        node.image = bpy.data.images.load(str(paint / f'{who}-{kind}.png'), check_existing=False)
        node.image.colorspace_settings.name = old.colorspace_settings.name
        node.image.pack()
        if not old.users:
            bpy.data.images.remove(old)
    rig['publication'] = 'Polish v8'
    bpy.ops.wm.save_as_mainfile(filepath=str(dest))
    (out / (who + '-detail.json')).write_text(
        json.dumps(
            dict(
                character=who,
                morphs=meta['morphs'],
                sourceV6=source,
                nativeBlendSHA256=hashlib.sha256(dest.read_bytes()).hexdigest(),
            ),
            indent=2,
        ) + '\n'
    )


if __name__ == '__main__':
    main()

"""Refine the original Repa, including its native rig and complete action set.

Blender 5.1: --background --python scripts/build-player-quality-review.py --
  --source .local-review/neutral-v2-tail-color-finish.glb
  --output .local-review/quality-review [--render]

The hash-pinned source and production assets are never written. UVs and facial
features are retained; this is a derivative of the original, not the v6-v8 mesh.
"""
import argparse
import hashlib
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Quaternion, Vector
from mathutils.kdtree import KDTree

SOURCE_SHA = 'f7c2bac53b5bd096834f62429bda0e30d8b18e8771cdce84e7547fbf4d41801f'
SCALE = 2.7130698335531633 / .8052492141723633
# Paced for Repa's cute INFP waddling personality
WALK_SPEED, RUN_SPEED = 1.35, 2.4
WALK_PERIOD, RUN_PERIOD = .40, .32
FPS = 100


def smooth(a, b, value):
    u = np.clip((value - a) / (b - a), 0, 1)
    return u * u * (3 - 2 * u)


def normalized(point):
    return Vector(((point.x + .15) * SCALE,
                   (point.y + .035) * SCALE,
                   (point.z + .4086564779281616) * SCALE))


def sculpt(point, head_weight=0, arm_weight=0, leg_weight=0, tail_weight=0):
    p = normalized(point)
    # Cute round chubby torso with subtle baby belly forward curvature
    belly_forward = float(smooth(0.40, 0.75, p.z) * (1 - smooth(0.85, 1.15, p.z)) * (1 - smooth(-0.45, -0.20, p.y)))
    torso = Vector((p.x * 1.04, p.y * 1.00 - 0.025 * belly_forward, p.z))
    head = Vector((p.x, p.y * .98, p.z))
    # MASTER muzzle is broader; the overall head ratio stays at the source size.
    face = float((1 - smooth(-.72, -.48, p.y)) * math.exp(-((p.z - 1.57) / .27)**4))
    head.x += p.x * .18 * math.exp(-(p.x / .38)**4) * face
    arm = p + Vector((math.copysign(.06, p.x), 0, 0))
    # Preserve full round volume of legs and paws (avoid flattening into duck feet)
    leg = Vector((p.x * 1.02, p.y * 1.02, p.z))

    # Chunky, majestic fluffy tail matching MASTER SSOT: radially expanded along bone axis
    P0 = normalized(Vector((-.08, .10, -.265)))
    P1 = normalized(Vector((.0775, .1375, -.325)))
    P2 = normalized(Vector((.205, .175, -.27625)))
    P3 = normalized(Vector((.29131, .175, -.16405)))
    min_dist = float('inf')
    best_proj = P0
    best_prog = 0.0
    for idx, (a, b) in enumerate([(P0, P1), (P1, P2), (P2, P3)]):
        ab = b - a
        t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
        proj = a + ab * t
        d = (p - proj).length
        if d < min_dist:
            min_dist = d
            best_proj = proj
            best_prog = idx + t
    radial = p - best_proj
    # Radially expand tail by up to 28% for full fluffy volume, tapering smoothly to 1.0 at root P0 to eliminate crease
    thick = 1.0 + 0.28 * float(smooth(0.0, 0.75, best_prog))
    tail = best_proj + radial * thick

    remaining = max(0, 1 - head_weight - arm_weight - leg_weight - tail_weight)
    return torso * remaining + head * head_weight + arm * arm_weight + leg * leg_weight + tail * tail_weight


def repaint(body, old_points, old_groups, features, out):
    """Repaint via the existing atlas and surface coordinates, including seams."""
    mesh = body.data
    material = mesh.materials[0]
    bsdf = material.node_tree.nodes['Principled BSDF']
    image_node = bsdf.inputs['Base Color'].links[0].from_node
    source = image_node.image
    width, height = source.size
    rgba = np.empty(width * height * 4, np.float32)
    source.pixels.foreach_get(rgba)
    rgba = rgba.reshape(height, width, 4)
    rgb = rgba[:, :, :3]
    r, g, b = [rgb[:, :, k].copy() for k in range(3)]
    orange = smooth(1.20, 1.65, r / np.maximum(g, .02)) * smooth(.12, .32, g) * smooth(1.08, 1.5, g / np.maximum(b, .02))
    copper = np.array([245/255, 124/255, 44/255], np.float32)
    cocoa = np.array([.32, .145, .065], np.float32)
    ivory = np.array([1., .951, .857], np.float32)
    rgb[:] = rgb * (1 - orange[:, :, None]) + copper * orange[:, :, None]
    cream = smooth(.65, .87, np.minimum.reduce([r, g, b]))
    rgb[:] = rgb * (1 - cream[:, :, None]) + ivory * np.clip(.94 + .06 * r, .94, 1)[:, :, None] * cream[:, :, None]
    dark = (1 - smooth(.25, .42, r)) * smooth(.04, .13, r) * smooth(1.1, 1.6, r / np.maximum(g, .02))
    rgb[:] = rgb * (1 - dark[:, :, None]) + cocoa * np.clip(.85 + r, .88, 1.12)[:, :, None] * dark[:, :, None]

    coverage = np.zeros((height, width), bool)
    uv = mesh.uv_layers.active.data
    mesh.calc_loop_triangles()
    for tri in mesh.loop_triangles:
        ids = list(tri.vertices)
        roles = np.array([[sum(w for n, w in old_groups[i] if predicate(n)) for i in ids] for predicate in [
            lambda n: n in ('hips', 'spine') or n.startswith(('arm.', 'leg.', 'shin.')),
            lambda n: n.startswith('foot.'), lambda n: n == 'head', lambda n: n.startswith('tail.'),
            lambda n: n.startswith(('arm.', 'hand.'))]])
        tex = np.array([uv[i].uv[:] for i in tri.loops]) * [width, height] - .5
        lo = np.maximum(np.floor(tex.min(0)).astype(int), 0)
        hi = np.minimum(np.ceil(tex.max(0)).astype(int), [width - 1, height - 1])
        if np.any(hi < lo):
            continue
        xx, yy = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
        e1, e2 = tex[1] - tex[0], tex[2] - tex[0]
        det = e1[0] * e2[1] - e2[0] * e1[1]
        if abs(det) < 1e-9:
            continue
        dx, dy = xx - tex[0, 0], yy - tex[0, 1]
        a, b = (dx * e2[1] - dy * e2[0]) / det, (e1[0] * dy - e1[1] * dx) / det
        c = 1 - a - b
        inside = (a >= -1e-5) & (b >= -1e-5) & (c >= -1e-5)
        sl = np.s_[lo[1]:hi[1] + 1, lo[0]:hi[0] + 1]
        coverage[sl] |= inside
        pts = np.array([body.data.vertices[i].co[:] for i in ids])
        pos = c[:, :, None] * pts[0] + a[:, :, None] * pts[1] + b[:, :, None] * pts[2]
        role = roles[:, 0, None, None] * c + roles[:, 1, None, None] * a + roles[:, 2, None, None] * b
        x, y, z = pos[:, :, 0], pos[:, :, 1], pos[:, :, 2]
        orange_body, foot, head, tail, arm_limb = role

        # MASTER: Dark brown gloves orthogonal to the arm cylinder axis, forming a clean cuff at the wrist
        # Wrist joint W = (0.8012, -0.1348, 0.9220) on +X side; limb direction u = (0.7803, -0.3469, -0.5204)
        t_arm = (np.abs(x) - 0.8012) * 0.7803 + (y - (-0.1348)) * (-0.3469) + (z - 0.9220) * (-0.5204)
        arm_isolation = smooth(0.55, 0.80, arm_limb) * smooth(0.55, 0.68, np.abs(x)) * smooth(0.65, 0.75, z)
        arm_glove = smooth(-0.04, 0.03, t_arm) * arm_isolation
        foot_glove = smooth(0.18, 0.55, foot)
        brown = np.maximum(foot_glove, arm_glove)
        effective_mitts = np.maximum(foot, arm_glove)
        color = copper * (1 - brown[:, :, None]) + cocoa * brown[:, :, None]
        angle = np.arctan2((z - .77) / .33, x / .34)
        radius = np.sqrt((x / .34)**2 + ((z - .77) / .33)**2)
        belly = (1 - smooth(.96, 1.015 + .025 * np.sin(angle * 19), radius)) * (1 - smooth(-.38, -.20, y))
        color = color * (1 - belly[:, :, None]) + ivory * belly[:, :, None]

        # Seamless neck coverage: bridge copper up beneath the chin to eliminate dark collar/seam
        neck_band = smooth(1.05, 1.25, z) * (1 - smooth(1.42, 1.60, z)) * (1 - smooth(-.55, -.25, y))
        amount = (smooth(.04, .35, orange_body + effective_mitts) * (1 - smooth(.40, .88, head)) * (1 - smooth(.08, .45, tail)) * inside)
        amount = np.maximum(amount, neck_band * inside * .96)

        # Sole pads: only on the very bottom contact plane (preserve source hand pads seamlessly)
        pad = np.zeros_like(x)
        sole = 1-smooth(.015,.045,z)
        u,v=np.abs(x)-.38,y+.19
        shapes=[1-smooth(.92,1.05,np.sqrt((u/.095)**2+(v/.087)**2))]
        for pu,pv in [(-.075,-.12),(0,-.155),(.075,-.12)]:
            shapes.append(1-smooth(.92,1.05,np.sqrt(((u-pu)/.032)**2+((v-pv)/.034)**2)))
        pad=np.maximum(pad,np.maximum.reduce(shapes)*sole)*smooth(.6,.9,foot)
        color = color*(1-pad[:,:,None])+np.array([1.,.64,.43])*pad[:,:,None]
        rgb[sl] = rgb[sl] * (1 - amount[:, :, None]) + color * amount[:, :, None]

        feature = features.get(ids[0])
        if not feature:
            front = (1-smooth(-.64,-.43,y))*smooth(.65,.95,head)*inside
            front *= 1-smooth(2.18,2.28,z)
            muzzle = 1-smooth(.98,1.02,np.sqrt((x/.31)**2+((z-1.55)/.23)**2))
            cheek = cream[sl]*smooth(.35,.48,np.abs(x))*(1-smooth(1.82,1.9,z))
            cheek_muzzle = np.maximum(muzzle,cheek)
            face_color = copper*(1-cheek_muzzle[:,:,None])+ivory*cheek_muzzle[:,:,None]
            rgb[sl]=rgb[sl]*(1-front[:,:,None])+face_color*front[:,:,None]

        # Exact O-B-O-B-O tail bands
        if tail.max() > .05:
            source_pts = np.array([normalized(old_points[i])[:] for i in ids])
            physical = c[:, :, None]*source_pts[0]+a[:, :, None]*source_pts[1]+b[:, :, None]*source_pts[2]
            best = np.full_like(x, 1e9); along = np.zeros_like(x)
            centers = [normalized(Vector(p)) for p in [(-.08,.10,-.265),(.0775,.1375,-.325),(.205,.175,-.27625),(.29131,.175,-.16405)]]
            total = sum((centers[k+1]-centers[k]).length for k in range(3)); distance=0
            for k in range(3):
                start=np.array(centers[k]); delta=np.array(centers[k+1]-centers[k]); length=float(np.linalg.norm(delta))
                u=np.clip(np.sum((physical-start)*delta,axis=2)/(length*length),0,1)
                dist=np.sum((physical-start-u[:, :, None]*delta)**2,axis=2); closer=dist<best
                along=np.where(closer,(distance+u*length)/total,along); best=np.minimum(best,dist); distance+=length
            ring = np.maximum(smooth(.20,.22,along)*(1-smooth(.38,.40,along)),smooth(.58,.60,along)*(1-smooth(.76,.78,along)))
            tail_color=copper*(1-ring[:, :, None])+cocoa*ring[:, :, None]
            amount=smooth(.02,.12,tail)*inside
            rgb[sl]=rgb[sl]*(1-amount[:, :, None])+tail_color*amount[:, :, None]

    for _ in range(8):
        count = np.zeros_like(coverage, np.float32)
        total = np.zeros_like(rgb)
        for axis, offset in ((0, 1), (0, -1), (1, 1), (1, -1)):
            mask = np.roll(coverage, offset, axis)
            count += mask
            total += np.roll(rgb, offset, axis) * mask[:, :, None]
        fill = ~coverage & (count > 0)
        rgb[fill] = total[fill] / count[fill, None]
        coverage |= fill

    atlas = np.ones((height,width+128,4),np.float32)
    atlas[:,:width]=rgba
    atlas[:,width:width+64,:3]=np.array([.16,.055,.018])
    atlas[:,width+64:,:3]=ivory
    for loop in mesh.loops:
        feature=features.get(loop.vertex_index)
        if feature:
            uv[loop.index].uv=((width+(96 if feature=='brow' else 32))/(width+128),.5)
        else:
            uv[loop.index].uv.x *= width/(width+128)
    rgba=atlas
    width+=128
    image = bpy.data.images.new('RepaCopperIvory', width, height, alpha=True)
    image.colorspace_settings.name = source.colorspace_settings.name
    image.pixels.foreach_set(rgba.ravel())
    image.filepath_raw = str(out / 'basecolor.png')
    image.file_format = 'PNG'
    image.save()
    loaded_image = bpy.data.images.load(str(out / 'basecolor.png'), check_existing=False)
    loaded_image.pack()
    image_node.image = loaded_image
    bsdf.inputs['Roughness'].default_value = .86
    bsdf.inputs['Specular IOR Level'].default_value = .22
    for node in material.node_tree.nodes:
        if node.type == 'NORMAL_MAP':
            node.inputs['Strength'].default_value = .20


def build(source, out, render):
    if hashlib.sha256(source.read_bytes()).hexdigest() != SOURCE_SHA:
        raise ValueError('Unexpected source: use the preserved tail-color-finish GLB')
    if source.resolve() == (out / 'repa-quality.glb').resolve():
        raise ValueError('Output must not overwrite the source')
    out.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = FPS
    bpy.ops.import_scene.gltf(filepath=str(source))
    old_rig = next(o for o in scene.objects if o.type == 'ARMATURE')
    body = bpy.data.objects['RepaNeutralBody']
    mesh = body.data
    old_points = [v.co.copy() for v in mesh.vertices]
    old_groups = [[(body.vertex_groups[g.group].name, g.weight) for g in v.groups] for v in mesh.vertices]
    old_bones = {b.name: (b.head_local.copy(), b.tail_local.copy()) for b in old_rig.data.bones}

    for v, groups in zip(mesh.vertices, old_groups):
        head_w = dict(groups).get('head', 0)
        arm_w = sum(w for n, w in groups if n.startswith(('arm.', 'hand.')))
        leg_w = sum(w for n, w in groups if n.startswith(('leg.', 'shin.', 'foot.')))
        tail_w = sum(w for n, w in groups if n.startswith('tail.'))
        v.co = sculpt(v.co, head_w, arm_w, leg_w, tail_w)
        torso_weight = sum(w for n, w in groups if n in ('hips', 'spine'))
        effective_torso_w = torso_weight * (1.0 - float(smooth(0.05, 0.40, tail_w)))
        if effective_torso_w > .05:
            center, radius = Vector((0, -.12, .72)), Vector((.64, .50, .55))
            d = Vector(((v.co.x-center.x)/radius.x, (v.co.y-center.y)/radius.y, (v.co.z-center.z)/radius.z))
            if d.length > .01:
                d.normalize()
                target = center + Vector((d.x*radius.x, d.y*radius.y, d.z*radius.z))
                # Smooth blending up to chest to eliminate sharp neck creasing
                v.co = v.co.lerp(target, .42 * effective_torso_w * (1 - float(smooth(1.08, 1.36, v.co.z))))

    weld, groups, vertex_group = {}, [], []
    for i, p in enumerate(old_points):
        key = tuple(round(x, 5) for x in p)
        if key not in weld:
            weld[key] = len(groups)
            groups.append([])
        group = weld[key]
        groups[group].append(i)
        vertex_group.append(group)
    neighbors = [set() for _ in groups]
    for edge in mesh.edges:
        a, b = (vertex_group[i] for i in edge.vertices)
        if a != b:
            neighbors[a].add(b)
            neighbors[b].add(a)
    # Seamless topological smoothing across welded vertices at the hip-tail junction to eliminate pinch crease
    for _ in range(8):
        new_pos = {}
        for gid in range(len(groups)):
            sample_v = mesh.vertices[groups[gid][0]]
            co = sample_v.co
            if 0.08 < co.x < 0.95 and 0.25 < co.y < 0.70 and 0.40 < co.z < 0.88:
                nb = neighbors[gid]
                if nb:
                    avg = sum((mesh.vertices[groups[n][0]].co for n in nb), Vector((0, 0, 0))) / len(nb)
                    new_pos[gid] = co.lerp(avg, 0.35)
        for gid, pos in new_pos.items():
            for vid in groups[gid]:
                mesh.vertices[vid].co = pos
    surface=KDTree(len(mesh.vertices))
    surface_ids=[]
    for i,v in enumerate(mesh.vertices):
        if len(groups[vertex_group[i]]) and dict(old_groups[i]).get('head',0)>.8 and v.co.y<-.4:
            surface.insert(Vector((v.co.x,v.co.z,0)),i)
            surface_ids.append(i)
    surface.balance()

    features, seen = {}, set()
    for start in range(len(groups)):
        if start in seen:
            continue
        queue, component = [start], []
        seen.add(start)
        while queue:
            group = queue.pop()
            component.extend(groups[group])
            for neighbor in neighbors[group]:
                if neighbor not in seen:
                    seen.add(neighbor)
                    queue.append(neighbor)
        if len(component) > 250:
            continue
        pts = [old_points[i] for i in component]
        if min(p.z for p in pts) < .06 or max(p.y for p in pts) > -.24:
            continue
        center = (Vector([min(p[k] for p in pts) for k in range(3)]) + Vector([max(p[k] for p in pts) for k in range(3)])) / 2
        c = normalized(center)
        if center.z > .15:
            kind, tx, tz, sx, sz = 'brow', math.copysign(.325,c.x), 1.98, 1.25, 1.20
        elif center.z < .106:
            kind, tx, tz, sx, sz = 'mouth', c.x*1.22, c.z-.08, 1.22, 1
        elif abs(c.x) < .10:
            kind, tx, tz, sx, sz = 'nose', 0, 1.68, 1.25, 1
        else:
            kind, tx, tz, sx, sz = 'eye', c.x + math.copysign(.022,c.x), c.z, 1, 1
        for i in component:
            p = normalized(old_points[i])
            px,pz=tx+(p.x-c.x)*sx,tz+(p.z-c.z)*sz
            nearest=surface.find_n(Vector((px,pz,0)),12)
            candidates=[(index,distance) for _,index,distance in nearest if index not in component]
            if candidates:
                denominator=sum(1/max(.002,distance)**2 for _,distance in candidates)
                sy=sum(mesh.vertices[index].co.y/max(.002,distance)**2 for index,distance in candidates)/denominator
            else:
                sy=p.y*.98
            back=max(normalized(q).y for q in pts)
            mesh.vertices[i].co=Vector((px, p.y*.98 if kind == 'eye' else sy-.008+(p.y-back)*.25, pz))
            features[i] = kind

    tail_amount = [sum(w for n, w in gs if n.startswith('tail.')) for gs in old_groups]
    coords = [sum((mesh.vertices[i].co for i in ids), Vector()) / len(ids) for ids in groups]
    for _ in range(4):
        for factor in (.32, -.34):
            updated = [p.copy() for p in coords]
            for g, ids in enumerate(groups):
                amount = max(tail_amount[i] for i in ids)
                if amount > .1 and neighbors[g]:
                    mean = sum((coords[n] for n in neighbors[g]), Vector()) / len(neighbors[g])
                    updated[g] = coords[g].lerp(mean, factor * amount)
            coords = updated
    for g, ids in enumerate(groups):
        for i in ids:
            mesh.vertices[i].co = coords[g]
    mesh.update()

    mesh.calc_loop_triangles()
    normals = [Vector() for _ in groups]
    for tri in mesh.loop_triangles:
        a, b, c = [mesh.vertices[i].co for i in tri.vertices]
        normal = (b - a).cross(c - a)
        for i in tri.vertices:
            normals[vertex_group[i]] += normal
    for normal in normals:
        normal.normalize()
    mesh.normals_split_custom_set([normals[vertex_group[loop.vertex_index]] for loop in mesh.loops])
    for p in mesh.polygons:
        p.use_smooth = True
    repaint(body, old_points, old_groups, features, out)
    body.parent = None
    body.matrix_world.identity()
    body.modifiers.clear()
    bpy.data.objects.remove(old_rig, do_unlink=True)
    for action in list(bpy.data.actions):
        bpy.data.actions.remove(action)

    armature = bpy.data.armatures.new('RepaQualityRig')
    rig = bpy.data.objects.new('RepaQualitySkeleton', armature)
    scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    spec = {}

    def bone(name, head, tail, parent=None, deform=True):
        b = armature.edit_bones.new(name)
        b.head, b.tail = head, tail
        if parent:
            b.parent = armature.edit_bones[parent]
        b.use_deform = deform
        if deform:
            spec[name] = {'head': list(head), 'tail': list(tail), 'parent': parent}
        return b

    bone('root', (0, 0, 0), (0, 0, .2))
    bone('hips', (0, 0, .70), (0, 0, 1), 'root')
    bone('spine', (0, 0, 1), (0, 0, 1.20), 'hips')
    bone('head', sculpt(old_bones['head'][0], head_weight=1), sculpt(old_bones['head'][1], head_weight=1), 'spine')
    for side, sign in [('L', -1), ('R', 1)]:
        shoulder, wrist = [sculpt(p, arm_weight=1) for p in old_bones['arm.' + side]]
        # Natural arm line along the fleshy limb axis with gentle backwards elbow bend
        elbow = shoulder.lerp(wrist, .50) + Vector((sign * .015, .015, -.005))
        bone('arm.' + side, shoulder, elbow, 'spine')
        bone('forearm.' + side, elbow, wrist, 'arm.' + side)
        bone('hand.' + side, wrist, sculpt(old_bones['hand.' + side][1], arm_weight=1), 'forearm.' + side)

        # Anatomically centered chubby straight legs and natural foot forward angle
        # Symmetrically aligned to limb axis (Y=-0.20) ensuring 100% IK reach during walking and running
        bone('leg.' + side, (sign * .35, -.20, .60), (sign * .36, -.20, .35), 'hips')
        bone('shin.' + side, (sign * .36, -.20, .35), (sign * .37, -.20, .13), 'leg.' + side)
        bone('foot.' + side, (sign * .37, -.20, .13), (sign * .37, -.36, .09), 'shin.' + side)
    for name in ('tail.01', 'tail.02', 'tail.03'):
        head, tail = [sculpt(p, tail_weight=1) for p in old_bones[name]]
        bone(name, head, tail, 'hips' if name == 'tail.01' else 'tail.%02d' % (int(name[-2:]) - 1))
    for side in ('L', 'R'):
        for kind, deform in [('Foot', 'foot.'), ('Hand', 'hand.')]:
            b = armature.edit_bones[deform + side]
            bone('CTRL' + kind + '.' + side, b.head.copy(), b.tail.copy(), 'root', False)
        for kind, prox, joint, end in [('Knee', 'leg.', 'shin.', 'foot.'), ('Elbow', 'arm.', 'forearm.', 'hand.')]:
            a = armature.edit_bones[prox + side].head.copy()
            mid = armature.edit_bones[joint + side].head.copy()
            c = armature.edit_bones[end + side].head.copy()
            axis = mid - a - (c - a) * ((mid - a).dot(c - a) / (c - a).length_squared)
            axis.normalize()
            pole = mid + axis * 1.2
            bone('POLE' + kind + '.' + side, pole, pole + Vector((0, 0, .1)), 'root', False)
    bpy.ops.object.mode_set(mode='OBJECT')

    body.vertex_groups.clear()
    for name in spec:
        body.vertex_groups.new(name=name)
    for v, original in zip(mesh.vertices, old_groups):
        weights = dict(original)
        for side, sign in [('L', -1), ('R', 1)]:
            names = ['leg.' + side, 'foot.' + side]
            amount = sum(weights.pop(n, 0) for n in names)
            if amount:
                envelope = max(amount, float(1 - smooth(.16, .34, v.co.z))) if sign * v.co.x > .07 else amount
                remaining = sum(weights.values())
                if remaining > 1e-7:
                    weights = {n: w * (1 - envelope) / remaining for n, w in weights.items()}
                amount = envelope
                lower = 1 - smooth(.28, .40, v.co.z)
                foot = 1 - smooth(.09, .17, v.co.z)
                weights['leg.' + side] = amount * (1 - lower)
                weights['shin.' + side] = amount * lower * (1 - foot)
                weights['foot.' + side] = amount * lower * foot
            amount = weights.pop('arm.' + side, 0)
            if amount:
                u = smooth(.56, .78, abs(v.co.x))
                weights['arm.' + side] = amount * (1 - u)
                weights['forearm.' + side] = amount * u
        top = sorted(weights.items(), key=lambda item: -item[1])[:4]
        total = sum(w for _, w in top)
        for name, weight in top:
            if weight > 1e-7:
                body.vertex_groups[name].add([v.index], float(weight / total), 'REPLACE')
    body.parent = rig

    group_weights = []
    for ids in groups:
        values = {}
        for i in ids:
            for g in mesh.vertices[i].groups:
                name = body.vertex_groups[g.group].name
                values[name] = values.get(name, 0) + g.weight / len(ids)
        group_weights.append(values)
    for _ in range(4):
        updated = [dict(w) for w in group_weights]
        for g, ids in enumerate(groups):
            p = mesh.vertices[ids[0]].co
            w = group_weights[g]
            if not neighbors[g] or p.z < .20 or p.z > 1.2 or w.get('head',0) > .05 or sum(v for n,v in w.items() if n.startswith('tail.')) > .05:
                continue
            average = {}
            for neighbor in neighbors[g]:
                for name, weight in group_weights[neighbor].items():
                    average[name] = average.get(name, 0) + weight / len(neighbors[g])
            updated[g] = {name: .65*w.get(name,0)+.35*average.get(name,0) for name in set(w)|set(average)}
        group_weights = updated
    for ids, weights in zip(groups, group_weights):
        top = sorted(weights.items(), key=lambda item: -item[1])[:4]
        total = sum(w for _, w in top)
        for i in ids:
            for vg in body.vertex_groups:
                vg.remove([i])
            for name, weight in top:
                if weight > 1e-7:
                    body.vertex_groups[name].add([i], float(weight/total), 'REPLACE')
    modifier = body.modifiers.new('Native skin', 'ARMATURE')
    modifier.object = rig
    bones = rig.pose.bones
    for p in bones:
        p.rotation_mode = 'QUATERNION'
    for side in ('L', 'R'):
        for joint, ctrl, pole in [('shin.', 'CTRLFoot.', 'POLEKnee.'), ('forearm.', 'CTRLHand.', 'POLEElbow.')]:
            p = bones[joint + side]
            con = p.constraints.new('IK')
            con.target, con.subtarget = rig, ctrl + side
            con.pole_target, con.pole_subtarget = rig, pole + side
            con.chain_count, con.use_stretch = 2, False
            p.ik_stretch = 0
            target = p.bone.head_local.copy()
            best = (float('inf'), 0)
            for k in range(72):
                con.pole_angle = 2 * math.pi * k / 72
                bpy.context.view_layer.update()
                error = (p.head - target).length
                if error < best[0]:
                    best = (error, con.pole_angle)
            con.pole_angle = best[1]
        for part, control in [('foot.', 'CTRLFoot.'), ('hand.', 'CTRLHand.')]:
            con = bones[part + side].constraints.new('COPY_ROTATION')
            con.target, con.subtarget = rig, control + side
            con.target_space = con.owner_space = 'WORLD'

    rest = {p.name: p.bone.head_local.copy() for p in bones}
    foot_ids = {side: [v.index for v in mesh.vertices if v.co.z < .055 and any(body.vertex_groups[g.group].name == 'foot.' + side and g.weight > .7 for g in v.groups)] for side in ('L', 'R')}
    butt_ids = [v.index for v in mesh.vertices if abs(v.co.x) < .45 and -.20 < v.co.y < .45 and .28 < v.co.z < .64 and any(body.vertex_groups[g.group].name == 'hips' and g.weight > .6 for g in v.groups)]
    tail_ids = [v.index for v in mesh.vertices if sum(g.weight for g in v.groups if body.vertex_groups[g.group].name.startswith('tail.')) > .7]
    assert all(len(ids) > 10 for ids in foot_ids.values()) and butt_ids

    def move(name, delta):
        bones[name].location = bones[name].bone.matrix_local.to_quaternion().inverted() @ Vector(delta)

    def rotate(name, axis, angle):
        q = bones[name].bone.matrix_local.to_quaternion()
        bones[name].rotation_quaternion = q.inverted() @ Quaternion(Vector(axis), angle) @ q

    def hand_orientation(side, raised=0, wave=0):
        if raised < 1e-4:
            bones['CTRLHand.' + side].rotation_quaternion = (1, 0, 0, 0)
            return

        bone = bones['hand.' + side].bone
        direction = (bone.tail_local - bone.head_local).normalized()
        def orientation(target, palm):
            target = Vector(target).normalized()
            q = direction.rotation_difference(target)
            normal = q @ Vector((0, -1, 0))
            normal = (normal - target * normal.dot(target)).normalized()
            palm = Vector(palm)
            palm = (palm - target * palm.dot(target)).normalized()
            twist = math.atan2(target.dot(normal.cross(palm)), normal.dot(palm))
            return Quaternion(target, twist) @ q

        sign = -1 if side == 'L' else 1
        # Waving: palm turns frontward towards camera with gentle wrist swing
        up = orientation((sign * .42, -.18, .92), (0, -1, 0))
        q = Quaternion((1, 0, 0, 0)).slerp(up, raised)
        if wave != 0 and raised > .05:
            wrist_swing = Quaternion(Vector((0, 0, 1)), .18 * math.sin(wave) * raised)
            q = q @ wrist_swing
        basis = bones['CTRLHand.' + side].bone.matrix_local.to_quaternion()
        bones['CTRLHand.' + side].rotation_quaternion = basis.inverted() @ q @ basis

    def vertices():
        bpy.context.view_layer.update()
        obj = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
        evaluated = obj.to_mesh()
        points = [v.co.copy() for v in evaluated.vertices]
        obj.to_mesh_clear()
        return points

    def pose(kind, phase):
        for p in bones:
            p.location = (0, 0, 0)
            p.rotation_quaternion = (1, 0, 0, 0)
            p.scale = (1, 1, 1)
        wave = phase * math.tau
        feet = {s: rest['foot.' + s].copy() for s in ('L', 'R')}
        hands = {s: rest['hand.' + s].copy() for s in ('L', 'R')}
        raised = 0.
        hip = Vector((0, 0, 0))
        heights = {'L': 0., 'R': 0.}
        seated = 1. if kind == 'sit' else 0.
        if kind == 'sitdown':
            seated = float(smooth(.12, .85, phase))
        if kind == 'standup':
            seated = 1 - float(smooth(.08, .88, phase))

        if kind in ('walk', 'run'):
            running = kind == 'run'
            period, speed, stance = (RUN_PERIOD, RUN_SPEED, .40) if running else (WALK_PERIOD, WALK_SPEED, .54)
            # Compensate ~18% skinning attenuation so surface vertices move at exact authored physics speed
            stride_speed = speed * (1.0 if running else 1.18)
            span = stride_speed * period * stance
            hip.z -= .055 if running else .035
            hip.z += (.015 if running else .009) * math.cos(2 * wave)
            hip.x = .018 * math.sin(wave)
            rotate('hips', (0, 1, 0), .025 * math.sin(wave))
            rotate('spine', (1, 0, 0), -.10 if running else -.025)
            rotate('spine', (0, 0, 1), -.035 * math.sin(wave))
            rotate('head', (0, 1, 0), -.012 * math.sin(wave - .25))
            rotate('tail.01', (0, 0, 1), .045 * math.sin(wave - .4))
            rotate('tail.02', (0, 0, 1), .075 * math.sin(wave - .8))
            rotate('tail.03', (0, 0, 1), .105 * math.sin(wave - 1.2))
            for side, offset in [('L', 0), ('R', .5)]:
                t = (phase + offset) % 1
                if t < stance:
                    forward, lift = span / 2 - stride_speed * period * t, 0
                else:
                    u = (t - stance) / (1 - stance)
                    tangent = -stride_speed * period * (1 - stance)
                    forward = (2*u**3-3*u*u+1)*(-span/2) + (u**3-2*u*u+u)*tangent + (-2*u**3+3*u*u)*(span/2) + (u**3-u*u)*tangent
                    lift = (.12 if running else .065) * math.sin(math.pi * u)**1.5
                feet[side].y -= forward
                feet[side].z += lift
                heights[side] = lift
                swing = math.sin(wave + offset * math.tau)
                hands[side].y += (.14 if running else .09) * swing
                hands[side].z += (.06 if running else .022) * (1 - math.cos(wave + offset * math.tau))
        elif kind == 'wave':
            envelope = float(smooth(0, .20, phase) * (1 - smooth(.80, 1, phase)))
            hands['R'] = hands['R'].lerp(Vector((.80, -.20, 1.22 + .025 * math.sin(6 * wave))), envelope)
            raised = envelope
            rotate('spine', (0, 0, 1), .04 * envelope)
            rotate('head', (0, 0, 1), -.05 * envelope)
            rotate('head', (0, 1, 0), -.04 * envelope)
            rotate('tail.02', (0, 0, 1), .06 * math.sin(3 * wave) * envelope)
            rotate('tail.03', (0, 0, 1), .08 * math.sin(3 * wave - .5) * envelope)
        elif kind == 'dance':
            hip.x = .065 * math.sin(wave)
            hip.z += .020 * math.sin(2 * wave)
            rotate('hips', (0, 1, 0), .075 * math.sin(wave))
            rotate('spine', (0, 0, 1), .085 * math.sin(wave))
            rotate('head', (0, 1, 0), -.045 * math.sin(wave - .3))
            # Smooth lagging wave down the tail
            rotate('tail.01', (0, 0, 1), .075 * math.sin(wave - .3))
            rotate('tail.02', (0, 0, 1), .135 * math.sin(wave - .7))
            rotate('tail.03', (0, 0, 1), .190 * math.sin(wave - 1.1))
            for side, offset in [('L', 0), ('R', .5)]:
                hands[side].z += .11 * (.5 + .5 * math.sin(wave + offset * math.tau))
                hands[side].y -= .055 * math.cos(wave + offset * math.tau)
        elif kind == 'jump':
            # Authentic jump arc with anticipatory squat, peak elevation (+0.36m), and landing cushion
            if phase < .18:
                prep = math.sin(phase / .18 * math.pi / 2)
                hip.z -= .065 * prep
                rotate('spine', (1, 0, 0), .07 * prep)
            elif phase < .82:
                air = math.sin((phase - .18) / .64 * math.pi)
                hip.z += .36 * air
                tuck = air**1.5
                for side, sign in [('L', -1), ('R', 1)]:
                    feet[side].y += .07 * tuck
                    feet[side].z += .12 * tuck
                    heights[side] = .12 * tuck
                    hands[side].x += sign * .09 * tuck
                    hands[side].z += .14 * tuck
                rotate('spine', (1, 0, 0), -.06 * air)
            else:
                land = math.sin((phase - .82) / .18 * math.pi)
                hip.z -= .055 * land
                rotate('spine', (1, 0, 0), .055 * land)
        if seated:
            hip.z += .11 * seated
            hip.y -= .28 * seated
            for side, sign in [('L', -1), ('R', 1)]:
                # Natural downward knee bend when seated
                feet[side] = feet[side].lerp(Vector((sign * .36, -.34, .22)), seated)
                heights[side] = .22 * seated
                hands[side] = hands[side].lerp(Vector((sign * .53, -.28, .84)), seated)
            rotate('spine', (1, 0, 0), .035 * seated)
        if kind in ('idle', 'sit'):
            bones['spine'].scale = (1 + .003 * math.sin(wave), 1 + .006 * math.sin(wave), 1 + .003 * math.sin(wave))
            rotate('head', (1, 0, 0), .012 * math.sin(wave - .4))
            for side in hands:
                hands[side].z += .008 * math.sin(wave)
        move('hips', hip)
        rotate('tail.01', (0, 0, 1), -.36 * seated + .025 * math.sin(wave - .5))
        rotate('tail.02', (0, 1, 0), -.08 * seated + .04 * math.sin(wave - 1))
        rotate('tail.03', (0, 0, 1), .045 * math.sin(wave - 1.6))
        tail_shift = Vector((.16 * seated, -.25 * seated, .19 * seated))
        move('tail.01', tail_shift)
        for side in feet:
            move('CTRLFoot.' + side, feet[side] - rest['foot.' + side])
            move('CTRLHand.' + side, hands[side] - rest['hand.' + side])
            hand_orientation(side, raised if side == 'R' else 0, 6 * wave)
        if seated:
            points = vertices()
            correction = (.505 - min(points[i].z for i in butt_ids)) * seated
            hip.z += correction
            move('hips', hip)
            for side in feet:
                feet[side].z += correction
                heights[side] += correction
                move('CTRLFoot.' + side, feet[side] - rest['foot.' + side])
        for _ in range(4):
            points = vertices()
            for side in feet:
                error = heights[side] - min(points[i].z for i in foot_ids[side])
                feet[side].z += error
                move('CTRLFoot.' + side, feet[side] - rest['foot.' + side])
        points = vertices()
        tail_shift.z += max(0, .035 - min(points[i].z for i in tail_ids))
        move('tail.01', tail_shift)
        bpy.context.view_layer.update()

    definitions = [('RepaIdle', 'idle', 3.2), ('RepaWalk', 'walk', WALK_PERIOD),
                   ('RepaRun', 'run', RUN_PERIOD), ('RepaSit', 'sit', 3.2),
                   ('RepaWave', 'wave', 2.4), ('RepaDance', 'dance', 1.6),
                   ('RepaJump', 'jump', .78), ('RepaSitDown', 'sitdown', .8),
                   ('RepaStandUp', 'standup', .72)]
    rig.animation_data_create()
    for name, kind, duration in definitions:
        action = bpy.data.actions.new(name)
        rig.animation_data.action = action
        n = round(duration * FPS)
        for frame in range(n + 1):
            pose(kind, frame / n)
            for p in bones:
                p.keyframe_insert('location', frame=frame)
                p.keyframe_insert('rotation_quaternion', frame=frame)
                p.keyframe_insert('scale', frame=frame)
        action.use_fake_user = True
        print('Authored', name, n + 1, 'frames', flush=True)
    rig.animation_data.action = bpy.data.actions['RepaIdle']
    scene.frame_set(0)
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.wm.save_as_mainfile(filepath=str(out / 'repa-quality.blend'))
    bpy.ops.export_scene.gltf(filepath=str(out / 'repa-quality.glb'), export_format='GLB',
        use_selection=True, export_animations=True, export_animation_mode='ACTIONS',
        export_anim_single_armature=True, export_force_sampling=True,
        export_frame_range=False, export_def_bones=True, export_extras=True)
    manifest = {'sourceSHA256': SOURCE_SHA, 'vertices': len(mesh.vertices),
                'triangles': sum(len(p.vertices) - 2 for p in mesh.polygons),
                'rig': spec, 'walkSpeed': WALK_SPEED, 'runSpeed': RUN_SPEED,
                'clips': {name: {'kind': kind, 'duration': duration} for name, kind, duration in definitions},
                'canon': {'page': 'page_96a4db1da2c08191bd2f2aa36d10f371', 'masterSHA256': 'ca90bd6bfcb51e6c9e2df152c554e2b8434465e9fe57d4b8a1a7ade1457e504d', 'orangeRGB': [245,124,44], 'tailBands': ['orange','brown','orange','brown','orange']}, 'scope': 'MASTER-first original Repa derivative; 19-bone native actions. Visual match requires separate review.'}
    (out / 'manifest.json').write_text(json.dumps(manifest, indent=2))
    if render:
        render_studio(scene, rig, out)


def render_studio(scene, rig, out):
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 32
    scene.render.resolution_x = scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = 'AgX'
    scene.world = bpy.data.worlds.new('Studio')
    scene.world.use_nodes = True
    scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.55, .58, .62, 1)
    scene.world.node_tree.nodes['Background'].inputs[1].default_value = .6
    def aim(obj, target):
        obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()
    for pos, power, size in [((-4, -6, 7), 1250, 6), ((6, -2, 4), 800, 6), ((1, 5, 6), 1100, 5)]:
        bpy.ops.object.light_add(type='AREA', location=pos)
        light = bpy.context.object
        light.data.energy, light.data.size = power, size
        light.data.shape = 'DISK'
        aim(light, (0, 0, 1.3))
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -.012))
    floor = bpy.context.object
    material = bpy.data.materials.new('Studio floor')
    material.diffuse_color = (.24, .28, .30, 1)
    floor.data.materials.append(material)
    bpy.ops.object.camera_add()
    camera = bpy.context.object
    camera.data.type, camera.data.ortho_scale = 'ORTHO', 4.18
    scene.camera = camera
    for name, offset in [('front', (0, -10, .5)), ('side', (10, 0, .5)), ('back', (0, 10, .5)), ('quarter', (7, -10, 1.6))]:
        center = Vector((.15, .13, 1.3))
        camera.location = center + Vector(offset)
        aim(camera, center)
        scene.render.filepath = str(out / ('refined-' + name + '.png'))
        bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--render', action='store_true')
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    build(args.source, args.output, args.render)

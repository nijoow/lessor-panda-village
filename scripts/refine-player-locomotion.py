"""Re-author only walk/run on the preserved quality rig, without resculpting it.

Blender -b --python scripts/refine-player-locomotion.py --
  --source .local-review/quality-review/repa-quality.blend
  --output .local-review/locomotion-review
Merge only these animation tracks with merge-player-locomotion.mjs afterwards.
"""
import argparse
import hashlib
import math
import sys
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector

SOURCE_SHA = '2396e52720fe8bb5a56f7f5b9608eebb1a44f62014a208258e45a8e3e492d908'
FPS = 100
GAITS = {'RepaWalk': (.52, 1.35, .54), 'RepaRun': (.40, 2.4, .40)}


def build(source, output):
    if hashlib.sha256(source.read_bytes()).hexdigest() != SOURCE_SHA:
        raise ValueError('Expected the preserved quality-review Blender source')
    output.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=str(source))
    scene = bpy.context.scene
    scene.render.fps = FPS
    rig = bpy.data.objects['RepaQualitySkeleton']
    body = bpy.data.objects['RepaNeutralBody']
    bones = rig.pose.bones
    rest = {p.name: p.bone.head_local.copy() for p in bones}
    foot_ids = {side: [v.index for v in body.data.vertices if v.co.z < .055 and any(
        body.vertex_groups[g.group].name == 'foot.' + side and g.weight > .7
        for g in v.groups)] for side in ('L', 'R')}
    tail_ids = [v.index for v in body.data.vertices if sum(g.weight for g in v.groups
        if body.vertex_groups[g.group].name.startswith('tail.')) > .7]
    calves = {side: [(v.index, next((g.weight for g in v.groups
        if body.vertex_groups[g.group].name == 'shin.' + side), 0))
        for v in body.data.vertices] for side in ('L', 'R')}
    calves = {side: [(index, weight) for index, weight in values if weight > .25]
              for side, values in calves.items()}
    constraints = [c for p in bones for c in p.constraints]
    deform = sorted((p for p in bones if p.bone.use_deform), key=lambda p: len(p.parent_recursive))

    def move(name, delta):
        bones[name].location = bones[name].bone.matrix_local.to_quaternion().inverted() @ Vector(delta)

    def rotate(name, axis, angle):
        basis = bones[name].bone.matrix_local.to_quaternion()
        # Compose, rather than silently overwriting lean with side-to-side rotation.
        bones[name].rotation_quaternion @= basis.inverted() @ Quaternion(Vector(axis), angle) @ basis

    def points():
        bpy.context.view_layer.update()
        obj = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
        mesh = obj.to_mesh()
        result = [v.co.copy() for v in mesh.vertices]
        obj.to_mesh_clear()
        return result

    def pose(phase, period, speed, stance, running):
        for p in bones:
            p.location = (0, 0, 0)
            p.rotation_quaternion = (1, 0, 0, 0)
            p.scale = (1, 1, 1)
        wave = phase * math.tau
        # Longer strides and a lower support hip keep the short leg's IK reachable.
        # The lowered hip removes the previous near-extension skin attenuation.
        # Keeping the old 1.18 compensation here would itself introduce sliding.
        stride_speed = speed
        span = stride_speed * period * stance
        hip = Vector((.016 * math.sin(wave), 0, 0))
        rotate('hips', (0, 1, 0), .020 * math.sin(wave))
        rotate('spine', (1, 0, 0), -.12 if running else -.025)
        rotate('spine', (0, 0, 1), -.025 * math.sin(wave))
        rotate('head', (1, 0, 0), .07 if running else .015)
        rotate('head', (0, 1, 0), -.012 * math.sin(wave - .25))
        for index in range(1, 4):
            rotate('tail.%02d' % index, (0, 0, 1),
                   (.025 + .020 * index) * math.sin(wave - .4 * index))

        feet, heights = {}, {}
        for side, sign, offset in [('L', -1, 0), ('R', 1, .5)]:
            t = (phase + offset) % 1
            if t < stance:
                forward, lift = span / 2 - stride_speed * period * t, 0
            else:
                u = (t - stance) / (1 - stance)
                tangent = -stride_speed * period * (1 - stance)
                forward = ((2*u**3-3*u*u+1)*(-span/2) + (u**3-2*u*u+u)*tangent
                           + (-2*u**3+3*u*u)*(span/2) + (u**3-u*u)*tangent)
                lift = (.145 if running else .080) * math.sin(math.pi * u)**1.5
            feet[side] = rest['foot.' + side] + Vector((0, -forward, lift))
            heights[side] = lift
            # Same-side arm counters the foot; elbows stay closer to the body.
            move('CTRLFoot.' + side, feet[side] - rest['foot.' + side])
        # Follow reachable support height instead of holding a deep crouch. This
        # keeps the plush calf from folding below the paw during the swing.
        limits = [feet[s].z - .037 + math.sqrt(max(.01, .464**2 - (feet[s].y + .20)**2)) - .60
                  for s in feet]
        low = min(limits)
        hip.z = low - .008 * math.log(sum(math.exp(-(h-low)/.008) for h in limits))
        move('hips', hip)
        for side, sign in [('L', -1), ('R', 1)]:
            forward = rest['foot.' + side].y - feet[side].y
            move('CTRLHand.' + side, (-sign * .075, forward * (.72 if running else .55),
                                     hip.z + (.045 if running else -.045)))
        for _ in range(5):
            vertices = points()
            for side in feet:
                feet[side].z += heights[side] - min(vertices[i].z for i in foot_ids[side])
                move('CTRLFoot.' + side, feet[side] - rest['foot.' + side])
        vertices = points()
        move('tail.01', (0, 0, max(0, .035 - min(vertices[i].z for i in tail_ids))))
        bpy.context.view_layer.update()

    # Other actions, source mesh/materials and the original .blend are untouched.
    rig.animation_data.action = None
    for name, (period, speed, stance) in GAITS.items():
        bpy.data.actions.remove(bpy.data.actions[name])
        action = bpy.data.actions.new(name)
        rig.animation_data.action = action
        count = round(period * FPS)
        for frame in range(count + 1):
            for constraint in constraints:
                constraint.mute = False
            pose(frame / count, period, speed, stance, name == 'RepaRun')
            vertices = points()
            matrices = {p.name: p.matrix.copy() for p in deform}
            # Broad plush calf weights can dip below the planted paw when bent.
            # Bake a small calf-only clearance correction; keep the foot's world
            # matrix fixed, rather than lifting the entire character or editing
            # its mesh/weights. Non-locomotion actions are never merged back.
            for side in calves:
                clearance = max(0, max((.002 - vertices[i].z) / weight for i, weight in calves[side]))
                if clearance > .06:
                    raise ValueError('Gait exceeds the preserved calf volume; shorten its stride')
                matrices['shin.' + side].translation.z += clearance
            for constraint in constraints:
                constraint.mute = True
            bpy.context.view_layer.update()
            for p in deform:
                p.matrix = matrices[p.name]
                bpy.context.view_layer.update()
                p.keyframe_insert('location', frame=frame)
                p.keyframe_insert('rotation_quaternion', frame=frame)
                p.keyframe_insert('scale', frame=frame)
        action.use_fake_user = True
        print('Authored', name, count + 1, 'frames', flush=True)
    rig.animation_data.action = bpy.data.actions['RepaIdle']
    scene.frame_set(0)
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.wm.save_as_mainfile(filepath=str(output / 'repa-locomotion.blend'))
    bpy.ops.export_scene.gltf(filepath=str(output / 'locomotion-tracks.glb'), export_format='GLB',
        use_selection=True, export_animations=True, export_animation_mode='ACTIONS',
        export_anim_single_armature=True, export_force_sampling=True,
        export_frame_range=False, export_def_bones=True, export_extras=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--source', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    build(args.source.resolve(), args.output.resolve())

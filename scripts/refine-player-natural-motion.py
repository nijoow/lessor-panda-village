"""Refine the preserved Repa mesh and author sagittal, phase-matched gaits.

Blender -b --python scripts/refine-player-natural-motion.py --
  --source .local-review/quality-review/repa-quality.blend --output NEW_DIRECTORY

The immutable source supplies the face, UV atlas, rig and seven existing actions.
The native authoring bones are baked; no runtime IK or additional dependency.
"""
import argparse
import hashlib
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Quaternion, Vector

SOURCE_SHA = '2396e52720fe8bb5a56f7f5b9608eebb1a44f62014a208258e45a8e3e492d908'
FPS = 200
MOTION = json.loads((Path(__file__).resolve().parent.parent / 'src/constants/playerLocomotion.json').read_text())
GAITS = {g['clip']:(g['period'],g['speed'],g['stance']) for g in MOTION.values()}


def smooth(a, b, x):
    u = max(0, min(1, (x-a)/(b-a)))
    return u*u*(3-2*u)


def build(source, output):
    if hashlib.sha256(source.read_bytes()).hexdigest() != SOURCE_SHA:
        raise ValueError('Unexpected authoring source')
    output.mkdir(parents=True, exist_ok=False)
    bpy.ops.wm.open_mainfile(filepath=str(source))
    scene = bpy.context.scene
    source_fps = scene.render.fps / scene.render.fps_base
    scene.render.fps = FPS
    rig = bpy.data.objects['RepaQualitySkeleton']
    body = bpy.data.objects['RepaNeutralBody']
    mesh, bones = body.data, rig.pose.bones
    deform = sorted([p for p in bones if p.bone.use_deform], key=lambda p: len(p.parent_recursive))
    rest = {p.name: p.bone.matrix_local.copy() for p in bones}
    constraints = [c for p in bones for c in p.constraints]
    original_positions = [v.co.copy() for v in mesh.vertices]
    original_weights = [{body.vertex_groups[g.group].name:g.weight for g in v.groups} for v in mesh.vertices]

    # Capture every non-locomotion pose before changing constraints or weights.
    preserved = {}
    for action in list(bpy.data.actions):
        if action.name in GAITS or action.name == 'RepaIdle':
            continue
        rig.animation_data.action = action
        frames = []
        for f in range(int(action.frame_range[0]), int(action.frame_range[1])+1):
            scene.frame_set(f)
            frames.append((round(f*FPS/source_fps), {p.name:p.matrix.copy() for p in deform}))
        preserved[action.name] = frames
    rig.animation_data.action = None
    for constraint in constraints:
        constraint.mute = True
    for p in bones:
        p.matrix_basis = Matrix.Identity(4)

    # Put the hip joint inside the pelvis rather than at the lower edge of the
    # visible thigh. This gives the short plush leg room to bend without forcing
    # its knee into a 120-degree fold. Rest geometry and external proportions do
    # not move. Retarget preserved poses by their skinning matrices.
    old_rest = {name: matrix.copy() for name, matrix in rest.items()}
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    for side in ('L','R'):
        leg = rig.data.edit_bones['leg.'+side]
        shin = rig.data.edit_bones['shin.'+side]
        leg.head.z = .70
        leg.tail.z = .38
        shin.head.z = .38
    bpy.ops.object.mode_set(mode='OBJECT')
    bones = rig.pose.bones
    deform = sorted([p for p in bones if p.bone.use_deform], key=lambda p: len(p.parent_recursive))
    rest = {p.name: p.bone.matrix_local.copy() for p in bones}
    for frames in preserved.values():
        for _, matrices in frames:
            for name in matrices:
                matrices[name] = matrices[name] @ old_rest[name].inverted() @ rest[name]

    # Weld only for computation: keep the original UV topology and vertex order.
    lookup, groups, ids = {}, [], []
    for i, p in enumerate(original_positions):
        key = tuple(round(v, 5) for v in p)
        if key not in lookup:
            lookup[key] = len(groups)
            groups.append([])
        ids.append(lookup[key]); groups[ids[-1]].append(i)
    neighbors = [set() for _ in groups]
    for edge in mesh.edges:
        a,b = [ids[i] for i in edge.vertices]
        if a != b:
            neighbors[a].add(b); neighbors[b].add(a)
    points = [sum((mesh.vertices[i].co for i in g), Vector())/len(g) for g in groups]
    for _ in range(8):
        for rate in (.38, -.39):
            next_points = [p.copy() for p in points]
            for g, indices in enumerate(groups):
                w = original_weights[indices[0]]
                hand = sum(v for n,v in w.items() if n.startswith('hand.'))
                shoulder = sum(v for n,v in w.items() if n.startswith(('arm.','forearm.')))
                amount = max(hand, shoulder*.45)
                if amount > .05 and neighbors[g]:
                    mean = sum((points[n] for n in neighbors[g]), Vector())/len(neighbors[g])
                    next_points[g] = points[g].lerp(mean, rate*amount)
            points = next_points
    for g, indices in enumerate(groups):
        for i in indices:
            mesh.vertices[i].co = points[g]

    # A softer mitten silhouette removes the scan's collapsed finger corrugation.
    for side in ('L','R'):
        inv = rest['hand.'+side].inverted()
        selected = [v for v in mesh.vertices if original_weights[v.index].get('hand.'+side,0)>.65]
        local = [inv@v.co for v in selected]
        lo = Vector([min(p[k] for p in local) for k in range(3)])
        hi = Vector([max(p[k] for p in local) for k in range(3)])
        center, radius = (lo+hi)/2, (hi-lo)/2
        for v in selected:
            p = inv@v.co
            d = Vector([(p[k]-center[k])/max(radius[k],.01) for k in range(3)])
            if d.length > .01:
                d.normalize()
                target = rest['hand.'+side]@(center+Vector([d[k]*radius[k] for k in range(3)]))
                v.co = v.co.lerp(target, .35*original_weights[v.index]['hand.'+side])

    # Anatomical leg weights: the sole follows its own ankle, the calf follows
    # the knee, and the upper thigh blends gradually into the plush pelvis.
    for v in mesh.vertices:
        w = dict(original_weights[v.index])
        for side in ('L','R'):
            leg_names = ['leg.'+side,'shin.'+side,'foot.'+side]
            envelope = sum(w.get(n,0) for n in leg_names)
            if envelope < .02:
                continue
            for n in leg_names: w.pop(n,None)
            sole = 1-smooth(.18,.30,v.co.z)
            knee = 1-smooth(.30,.48,v.co.z)
            if v.co.z < .13:
                envelope = 1
                w = {}
            w['foot.'+side] = envelope*sole
            w['shin.'+side] = envelope*(1-sole)*knee
            w['leg.'+side] = envelope*(1-sole)*(1-knee)
        top = sorted(w.items(),key=lambda x:-x[1])[:4]
        total = sum(x[1] for x in top)
        for vg in body.vertex_groups: vg.remove([v.index])
        for name, weight in top:
            if weight>1e-7: body.vertex_groups[name].add([v.index],weight/total,'REPLACE')
    # Normal continuity across UV seams, while preserving the complete face.
    mesh.update(); mesh.calc_loop_triangles()
    normals = [Vector() for _ in groups]
    for tri in mesh.loop_triangles:
        a,b,c = [mesh.vertices[i].co for i in tri.vertices]
        normal = (b-a).cross(c-a)
        for i in tri.vertices: normals[ids[i]] += normal
    for n in normals: n.normalize()
    mesh.normals_split_custom_set([normals[ids[l.vertex_index]] for l in mesh.loops])

    foot_ids = {s:[v.index for v in mesh.vertices if v.co.z<.055 and any(
        body.vertex_groups[g.group].name=='foot.'+s and g.weight>.7 for g in v.groups)] for s in ('L','R')}
    tail_ids = [v.index for v in mesh.vertices if sum(g.weight for g in v.groups if body.vertex_groups[g.group].name.startswith('tail.'))>.7]
    def evaluated():
        bpy.context.view_layer.update()
        obj = body.evaluated_get(bpy.context.evaluated_depsgraph_get()); m = obj.to_mesh()
        p = [v.co.copy() for v in m.vertices]; obj.to_mesh_clear(); return p
    def apply(matrices):
        for p in deform:
            p.matrix = matrices[p.name]
            bpy.context.view_layer.update()
    def rotation(axis,angle):
        return Quaternion(Vector(axis),angle).to_matrix().to_4x4()
    def frame_at(name, point, delta_rotation=None):
        return Matrix.Translation(point) @ (delta_rotation or Matrix.Identity(4)) @ rest[name].to_quaternion().to_matrix().to_4x4()
    def solve(a,b,end,target,pole,matrices,clamp_target=False):
        hip = matrices[a].translation.copy()
        l1 = (rest[b].translation-rest[a].translation).length
        l2 = (rest[end].translation-rest[b].translation).length
        diff = target-hip; length = max(.001,diff.length); direction = diff/length
        distance = min(length,l1+l2-.001)
        if clamp_target:
            target=hip+direction*distance
        toward = Vector(pole)-direction*Vector(pole).dot(direction)
        toward.normalize()
        along = (l1*l1-l2*l2+distance*distance)/(2*distance)
        knee = hip+direction*along+toward*math.sqrt(max(0,l1*l1-along*along))
        for name,point,tip in [(a,hip,knee),(b,knee,target)]:
            initial = (bones[name].bone.tail_local-bones[name].bone.head_local).normalized()
            q = initial.rotation_difference((tip-point).normalized())
            matrices[name] = frame_at(name,point,q.to_matrix().to_4x4())
        return target
    def pose(phase,period,speed,stance,running=False,idle=False):
        angle = phase*math.tau
        matrices = {n:m.copy() for n,m in rest.items()}
        # Sagittal knees, small pelvic rotation, and no lateral toddler sway.
        hip_delta = Vector((.009*math.sin(angle),0,-.038 if idle else 0))
        flight = 0
        if running:
            step = phase%.5
            if step>stance: flight=.045*math.sin(math.pi*(step-stance)/(.5-stance))
        # Follow a reachable pelvis height over the cycle. A permanently lowered
        # pelvis made the passing knee fold against the belly on every step.
        def foot_path(t):
            span=speed*period*stance
            if idle: return 0,0
            if t<stance: return span/2-speed*period*t,0
            u=(t-stance)/(1-stance); tangent=-speed*period*(1-stance)
            forward=(2*u**3-3*u*u+1)*(-span/2)+(u**3-2*u*u+u)*tangent+(-2*u**3+3*u*u)*(span/2)+(u**3-u*u)*tangent
            lift=(.115 if running else .055)*math.sin(math.pi*u)**1.4
            return forward,lift
        if not idle:
            limits=[]
            for side,offset in [('L',0),('R',.5)]:
                forward,lift=foot_path((phase+offset)%1)
                length=(rest['shin.'+side].translation-rest['leg.'+side].translation).length+(rest['foot.'+side].translation-rest['shin.'+side].translation).length
                limits.append(rest['foot.'+side].translation.z-.038+lift+math.sqrt(max(.01,(length-.008)**2-forward**2)))
            desired=.575 if not running else .60+flight
            limits.append(desired)
            low=min(limits)
            height=low-.008*math.log(sum(math.exp(-(v-low)/.008) for v in limits))
            hip_delta.z=height-rest['leg.L'].translation.z
        hip_rot = rotation((0,0,1),(.025 if not idle else .006)*math.sin(angle))
        matrices['hips'] = frame_at('hips',rest['hips'].translation+hip_delta,hip_rot)
        pelvis_delta = matrices['hips']@rest['hips'].inverted()
        matrices['spine'] = pelvis_delta@rest['spine']@rotation((1,0,0),.12 if running else .015 if not idle else .004*math.sin(angle))
        torso_delta = matrices['spine']@rest['spine'].inverted()
        matrices['head'] = torso_delta@rest['head']@rotation((1,0,0),-.07 if running else -.012 if not idle else .004*math.sin(angle-.5))
        feet, lifts = {}, {}
        for side, sign, offset in [('L',-1,0),('R',1,.5)]:
            forward,lift=foot_path((phase+offset)%1)
            foot=rest['foot.'+side].translation+Vector((0,-forward,lift))
            feet[side],lifts[side]=foot,lift
            matrices['leg.'+side]=pelvis_delta@rest['leg.'+side]
            solve('leg.'+side,'shin.'+side,'foot.'+side,foot,(0,-1,0),matrices)
            matrices['foot.'+side]=frame_at('foot.'+side,foot)
            # Opposite arm/leg motion, elbows trailing and hands relaxed down.
            hand=Vector((sign*.69,-.14+forward*(.65 if running else .48),.84+(.11 if running else 0)))+hip_delta
            matrices['arm.'+side]=torso_delta@rest['arm.'+side]
            hand=solve('arm.'+side,'forearm.'+side,'hand.'+side,hand,(sign*.15,1,0),matrices,clamp_target=True)
            # Carry the paw with the forearm's rotation, including its roll.
            # A world-fixed paw direction was creating a kink at the wrist.
            forearm_delta=matrices['forearm.'+side]@rest['forearm.'+side].inverted()
            hand_rotation=forearm_delta.to_quaternion()@rest['hand.'+side].to_quaternion()
            matrices['hand.'+side]=Matrix.LocRotScale(hand,hand_rotation,Vector((1,1,1)))
        previous=pelvis_delta
        for i in range(1,4):
            name='tail.%02d'%i
            matrices[name]=previous@rest[name]@rotation((0,0,1),.018*math.sin(angle-.5*i))
            previous=matrices[name]@rest[name].inverted()
        # Sole calibration changes IK targets, never translates a bent calf out
        # of its knee or distorts an ankle to make a numerical test pass.
        for _ in range(3):
            apply(matrices); vertices=evaluated()
            for side in feet:
                feet[side].z+=lifts[side]-min(vertices[i].z for i in foot_ids[side])
                matrices['leg.'+side]=pelvis_delta@rest['leg.'+side]
                solve('leg.'+side,'shin.'+side,'foot.'+side,feet[side],(0,-1,0),matrices)
                matrices['foot.'+side]=frame_at('foot.'+side,feet[side])
        apply(matrices); vertices=evaluated()
        clearance=max(0,.025-min(vertices[i].z for i in tail_ids))
        for i in range(1,4): matrices['tail.%02d'%i].translation.z+=clearance
        apply(matrices)
        return matrices

    # Bake all poses explicitly, so changing a gait cannot silently re-evaluate
    # the old seat or jump with a different IK pole constraint.
    for action in list(bpy.data.actions): bpy.data.actions.remove(action)
    def save_action(name, frames):
        action=bpy.data.actions.new(name);rig.animation_data.action=action
        for f,matrices in frames:
            apply(matrices)
            for p in deform:
                p.keyframe_insert('location',frame=f);p.keyframe_insert('rotation_quaternion',frame=f);p.keyframe_insert('scale',frame=f)
        action.use_fake_user=True
        print('Baked',name,len(frames),flush=True)
    idle_pose = pose(0,3.2,0,.5,idle=True)
    def blend(a,b,weight):
        result={}
        for name in (p.name for p in deform):
            pa,qa,sa=a[name].decompose();pb,qb,sb=b[name].decompose()
            result[name]=Matrix.LocRotScale(pa.lerp(pb,weight),qa.slerp(qb,weight),sa.lerp(sb,weight))
        return result
    for name,frames in preserved.items():
        if name in ('RepaStandUp','RepaSitDown'):
            start,end=frames[0][0],frames[-1][0]
            adjusted=[]
            for f,matrices in frames:
                phase=(f-start)/max(1,end-start)
                if name=='RepaStandUp': matrices=blend(matrices,idle_pose,smooth(.70,1,phase))
                else: matrices=blend(idle_pose,matrices,smooth(0,.30,phase))
                adjusted.append((f,matrices))
            frames=adjusted
        save_action(name,frames)
    for name,(period,speed,stance) in {**GAITS,'RepaIdle':(3.2,0,.5)}.items():
        rig.animation_data.action=None
        count=round(period*FPS)
        frames=[(f,pose(f/count,period,speed,stance,name=='RepaRun',name=='RepaIdle')) for f in range(count+1)]
        save_action(name,frames)
    rig.animation_data.action=bpy.data.actions['RepaIdle'];scene.frame_set(0)
    bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);body.select_set(True);bpy.context.view_layer.objects.active=rig
    bpy.ops.wm.save_as_mainfile(filepath=str(output/'repa-natural.blend'))
    bpy.ops.export_scene.gltf(filepath=str(output/'repa-natural.glb'),export_format='GLB',use_selection=True,
        export_animations=True,export_animation_mode='ACTIONS',export_anim_single_armature=True,
        export_force_sampling=True,export_frame_range=False,export_def_bones=True,export_extras=True)
    face=[i for i,w in enumerate(original_weights) if w.get('head',0)>.9]
    report={'sourceSHA256':SOURCE_SHA,'gaits':GAITS,'vertices':len(mesh.vertices),
        'triangles':sum(len(p.vertices)-2 for p in mesh.polygons),
        'faceMaximumDelta':max((mesh.vertices[i].co-original_positions[i]).length for i in face),
        'scope':'preserved face/UV and joint hierarchy; softened mittens/shoulders; hip/knee pivots repositioned; wrists follow forearms; bounded limb reach',
        'jointCorrection':{'hipHeight':.70,'kneeHeight':.38,'wrist':'forearm-relative rotation','reach':'clamped arm targets'},
        'outputSHA256':hashlib.sha256((output/'repa-natural.glb').read_bytes()).hexdigest()}
    (output/'manifest.json').write_text(json.dumps(report,indent=2));print(json.dumps(report),flush=True)


if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--source',type=Path,required=True);p.add_argument('--output',type=Path,required=True)
    args=p.parse_args(sys.argv[sys.argv.index('--')+1:]);build(args.source.resolve(),args.output.resolve())

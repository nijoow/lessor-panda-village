"""Author Stride v9.2 cleanly from the verified v8 scene without touching v9 or v9.1."""
import math
import hashlib
import json
import sys
from pathlib import Path
import bpy
from mathutils import Vector, Quaternion
from mathutils.bvhtree import BVHTree

sys.dont_write_bytecode = True
here = Path(__file__).resolve().parent
sys.path.insert(0, str(here))
from shape import refit, coat_bones, rebuild_cushions, soften_haunch, PALM
from gait import leg, make_frames, smooth, SIDES

ACTIONS = ('Idle', 'Walk', 'Run', 'Wave', 'Jump', 'SitDown', 'Sit', 'StandUp', 'Dance')
ARMS = ('clavicle', 'upper_arm', 'forearm', 'elbow_roll', 'paw')


def digest(path):
  return hashlib.sha256(path.read_bytes()).hexdigest()


def capture(rig):
  scene = bpy.context.scene
  who = rig['character']
  result = {}
  for clip in ACTIONS:
    if clip in ('Walk', 'Run'):
      continue
    action = bpy.data.actions[who + clip]
    rig.animation_data.action = action
    rows = []
    end = int(action.frame_range[1])
    for f in range(end + 1):
      scene.frame_set(f)

      def delta(n):
        p = rig.pose.bones[n]
        return p.matrix @ p.bone.matrix_local.inverted()

      rotations = {n + '.' + s: delta(n + '.' + s).to_quaternion() for s, _ in SIDES for n in ARMS}
      rotations['spine'] = delta('spine').to_quaternion()
      hips = {s: rig.pose.bones['thigh.' + s].head.copy() for s, _ in SIDES}
      feet = {s: (rig.pose.bones['foot.' + s].head.copy(), delta('foot.' + s).to_quaternion()) for s, _ in SIDES}
      haunch = {s: delta('haunch.' + s).copy() for s, _ in SIDES}
      slides = {
        s: rig.data.bones['clavicle.' + s].matrix_local.to_quaternion() @ rig.pose.bones['clavicle.' + s].location
        for s, _ in SIDES
      }
      rows.append((f, rotations, hips, feet, haunch, delta('pelvis').copy(), slides))
    result[clip] = rows
  rig.animation_data.action = None
  return result


def bind(rig, arms):
  bpy.ops.object.select_all(action='DESELECT')
  rig.select_set(True)
  bpy.context.view_layer.objects.active = rig
  bpy.ops.object.mode_set(mode='EDIT')
  bones = rig.data.edit_bones
  for name, (head, tail) in arms.items():
    bones[name].head = head
    bones[name].tail = tail
  for side, _ in SIDES:
    upper, shin = bones['thigh.' + side], bones['shin.' + side]
    knee = shin.head.copy()
    knee.y = -.226
    knee.z = .364
    upper.tail = knee
    shin.head = knee
    helper = bones.new('calf_coat.' + side)
    helper.head = knee
    helper.tail = knee.lerp(shin.tail, .57)
    helper.parent = bones['pelvis']
    helper.use_deform = True
  bpy.ops.object.mode_set(mode='OBJECT')


class Baker:
  def __init__(self, rig):
    self.rig = rig
    self.last = {}
    self.bind = {b.name: b.matrix_local.to_quaternion() for b in rig.data.bones}

  def rotation(self, n, parent, world, f):
    basis = self.bind[n]
    key = basis.inverted() @ parent.inverted() @ world @ basis
    key.normalize()
    if n in self.last:
      key.make_compatible(self.last[n])
    self.last[n] = key.copy()
    p = self.rig.pose.bones[n]
    p.rotation_mode = 'QUATERNION'
    p.rotation_quaternion = key
    p.keyframe_insert('rotation_quaternion', frame=f, group=n)

  def translate(self, n, v, f):
    p = self.rig.pose.bones[n]
    p.location = self.bind[n].inverted() @ v
    p.keyframe_insert('location', frame=f, group=n)


def retain_performances(rig, snapshots):
  for clip, rows in snapshots.items():
    rig.animation_data.action = bpy.data.actions[rig['character'] + clip]
    writer = Baker(rig)
    for f, orient, hips, feet, haunch, pelvis, slides in rows:
      writer.translate('tail.01', Vector((0, 0, 0)), f)
      for side, _ in SIDES:
        if clip == 'Wave' and side == 'R':
          t = f / rows[-1][0]
          lift = smooth(t / .23) * smooth((1 - t) / .24)
          # Compensate for the lowered shoulder pivot and inward-tucked PALM=.332:
          # open the waving hand cheerfully outward/upward and face the pads toward camera.
          abduct = Quaternion((0, 1, 0), math.radians(5.5 * lift))
          elevate = Quaternion((1, 0, 0), math.radians(-4.5 * lift))
          turn = Quaternion((0, 0, 1), math.radians(2.5 * lift))
          base_open = turn @ abduct @ elevate
          for segment, supinate in (('upper_arm', 1.0), ('elbow_roll', 2.5), ('forearm', 4.0), ('paw', 6.0)):
            n = segment + '.R'
            cur = base_open @ orient[n]
            bone_axis = (cur @ rig.data.bones[n].matrix_local.to_quaternion() @ Vector((0, 1, 0))).normalized()
            orient[n] = Quaternion(bone_axis, math.radians(supinate * lift)) @ cur
        for kind in ARMS:
          n = kind + '.' + side
          writer.rotation(n, orient[rig.pose.bones[n].parent.name], orient[n], f)
        slide = slides[side].copy()
        if clip == 'Wave' and side == 'R':
          t = f / rows[-1][0]
          h = smooth(t / .23) * smooth((1 - t) / .24)
          # Lift slightly higher and clearer of the cheek from the lowered shoulder socket.
          slide += Vector((.046 * h, -.066 * h, .024 * h))
        writer.translate('clavicle.' + side, slide, f)
        point, footrot = feet[side]
        thigh, shin, _, _ = leg(rig.data.bones, side, hips[side], point)
        writer.rotation('thigh.' + side, pelvis.to_quaternion(), thigh, f)
        writer.rotation('shin.' + side, thigh, shin, f)
        writer.rotation('foot.' + side, shin, footrot, f)
        n = 'calf_coat.' + side
        bone = rig.data.bones[n]
        d = haunch[side]
        writer.rotation(n, pelvis.to_quaternion(), d.to_quaternion(), f)
        wanted = d @ bone.head_local
        parent_point = pelvis @ bone.head_local
        writer.translate(n, pelvis.to_quaternion().inverted() @ (wanted - parent_point), f)


def count_shoe_tail_hits(rig, coat, tail, action, samples=96):
  scene = bpy.context.scene
  m = coat.data
  shoe = [p.vertices[:] for p in m.polygons if max(m.vertices[i].co.z for i in p.vertices) < .205]
  rig.animation_data.action = action
  hits = 0
  for k in range(samples):
    f = action.frame_range[1] * k / samples
    scene.frame_set(int(f), subframe=f % 1)
    dg = bpy.context.evaluated_depsgraph_get()
    foot = BVHTree.FromPolygons([v.co for v in coat.evaluated_get(dg).data.vertices], shoe)
    if foot.overlap(BVHTree.FromObject(tail, dg)):
      hits += 1
  return hits


def animate_gaits(rig, parts, config):
  coat, tail = parts[5], parts[7]
  chosen_tail = {}
  for clip in ('Walk', 'Run'):
    run = clip == 'Run'
    a = bpy.data.actions[rig['character'] + clip]
    rig.animation_data.action = a
    end = int(a.frame_range[1])
    new_end = config[clip.lower()]['frames']
    for layer in a.layers:
      for strip in layer.strips:
        for bag in strip.channelbags:
          if bag.slot_handle != rig.animation_data.action_slot.handle:
            for fc in bag.fcurves:
              for key in fc.keyframe_points:
                key.co.x *= new_end / end
                key.handle_left.x *= new_end / end
                key.handle_right.x *= new_end / end
              fc.update()

    # Find the lowest rump-anchored tail.01 offset that achieves 0 rear-shoe contacts + attached root.
    ty = .175 if run else .135
    tz = .120 if run else .115
    for attempt in range(12):
      for layer in a.layers:
        for strip in layer.strips:
          for bag in strip.channelbags:
            if bag.slot_handle == rig.animation_data.action_slot.handle:
              for fc in list(bag.fcurves):
                bag.fcurves.remove(fc)
      writer = Baker(rig)
      for p in rig.pose.bones:
        p.location = (0, 0, 0)
        p.rotation_quaternion = Quaternion()
      for f, world, translations in make_frames(rig, parts, clip, config[clip.lower()], tail_offset=(0.0, ty, tz)):
        for name, rotation in world.items():
          parent = rig.pose.bones[name].parent
          writer.rotation(name, world[parent.name] if parent else Quaternion(), rotation, f)
        for name, translation in translations.items():
          writer.translate(name, translation, f)
      for layer in a.layers:
        for strip in layer.strips:
          bag = strip.channelbag(rig.animation_data.action_slot)
          for fc in bag.fcurves:
            for point in fc.keyframe_points:
              point.interpolation = 'LINEAR'
      assert abs(a.frame_range[1] - new_end) < .001, (clip, a.frame_range[:])
      hits = count_shoe_tail_hits(rig, coat, tail, a, samples=96)
      if hits == 0:
        chosen_tail[clip] = [round(ty, 4), round(tz, 4)]
        break
      ty += .008
      tz += .016
    else:
      raise AssertionError(f'{rig["character"]} {clip} tail still touched shoe at {(ty, tz)}')
  rig.animation_data.action = bpy.data.actions[rig['character'] + 'Idle']
  bpy.context.scene.frame_set(0)
  return chosen_tail


def main():
  args = sys.argv[sys.argv.index('--') + 1:]
  out = Path(args[0]).resolve()
  paint = Path(args[1]).resolve() if len(args) > 1 else None
  out.mkdir(exist_ok=True, parents=True)
  original = Path(bpy.data.filepath)
  who = original.stem
  target = out / original.name
  if target.exists():
    raise FileExistsError(target)
  old = json.loads(original.with_name(who + '-detail.json').read_text())
  assert digest(original) == old['nativeBlendSHA256']
  rig = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
  parts = {int(o.name[:2]): o for o in rig.children if o.type == 'MESH'}
  snapshots = capture(rig)
  axes = refit(parts[5], rig, who == 'Remi')
  bind(rig, axes)
  coat_bones(parts[5], rig)
  soften_haunch(parts[5])
  rebuild_cushions(parts[5], parts[8], rig, who == 'Remi', palm_u=PALM)
  parts = {int(o.name[:2]): o for o in rig.children if o.type == 'MESH'}
  retain_performances(rig, snapshots)
  config = json.loads((here.parents[2] / 'src/constants/playerStride.json').read_text())
  chosen_tail = animate_gaits(rig, parts, config)
  print(who, 'chosen_tail_yz:', chosen_tail)
  if paint is not None:
    for node in parts[5].data.materials[0].node_tree.nodes:
      if node.type != 'TEX_IMAGE' or not node.image:
        continue
      old_img = node.image
      kind = next(k for k in ('color', 'normal', 'orm') if k in old_img.name.lower())
      node.image = bpy.data.images.load(str(paint / f'{who}-{kind}.png'), check_existing=False)
      node.image.colorspace_settings.name = old_img.colorspace_settings.name
      node.image.pack()
      if not old_img.users:
        bpy.data.images.remove(old_img)
  rig['publication'] = 'Stride v9.2'
  bpy.ops.wm.save_as_mainfile(filepath=str(target))
  info = {
    'character': who,
    'sourceV8': old['nativeBlendSHA256'],
    'nativeBlendSHA256': digest(target),
    'morphs': old['morphs'],
  }
  (out / (who + '-detail.json')).write_text(json.dumps(info, indent=2) + '\n')


if __name__ == '__main__':
  main()

"""Render exported GLB over stationary ground with proper shape-key NLA muting and clip action sync."""
import bpy
import math
import sys
from pathlib import Path
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
src, out = map(lambda p: Path(p).resolve(), args[:2])
flags = set(args[2:])
out.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps = 100
bpy.ops.import_scene.gltf(filepath=str(src))
who = src.stem
rig = next(o for o in sc.objects if o.type == 'ARMATURE')
head = next((o for o in sc.objects if o.type == 'MESH' and o.data.shape_keys), None)
anchor = bpy.data.objects.new('Moving character', None)
sc.collection.objects.link(anchor)
for o in list(sc.objects):
  if o != anchor and not o.parent:
    o.parent = anchor
for tr in rig.animation_data.nla_tracks:
  tr.mute = True
if head and head.data.shape_keys.animation_data:
  for tr in head.data.shape_keys.animation_data.nla_tracks:
    tr.mute = True

sc.render.engine = 'CYCLES'
sc.cycles.samples = 10
sc.cycles.use_denoising = True
sc.cycles.device = 'CPU'
sc.view_settings.view_transform = 'Standard'
sc.world = bpy.data.worlds.new('Sky')
sc.world.use_nodes = True
bg = next(n for n in sc.world.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs[0].default_value = (.90, .94, 1, 1)
bg.inputs[1].default_value = .50


def lamp(x, y, z, power, size, tint):
  bpy.ops.object.light_add(type='AREA', location=(x, y, z))
  o = bpy.context.object
  o.parent = anchor
  o.data.energy = power
  o.data.shape = 'DISK'
  o.data.size = size
  o.data.color = tint
  o.rotation_euler = (Vector((0, 0, 1.2)) - o.location).to_track_quat('-Z', 'Y').to_euler()


lamp(-3.6, -5.5, 6.7, 465, 4.5, (1, .95, .88))
lamp(5, -4, 3.2, 196, 4.7, (.9, .95, 1))
lamp(2.8, 2.9, 5.2, 235, 3.7, (1, .93, .83))
bpy.ops.mesh.primitive_plane_add(size=300)
floor = bpy.context.object
floor.location.z = -.002
mat = bpy.data.materials.new('Ground with half-unit registration marks')
mat.use_nodes = True
nodes = mat.node_tree.nodes
links = mat.node_tree.links
shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
position = nodes.new('ShaderNodeNewGeometry')
separate = nodes.new('ShaderNodeSeparateXYZ')
links.new(position.outputs['Position'], separate.inputs[0])
repeat = nodes.new('ShaderNodeMath')
repeat.operation = 'PINGPONG'
repeat.inputs[1].default_value = .35
links.new(separate.outputs['Y'], repeat.inputs[0])
strip = nodes.new('ShaderNodeMath')
strip.operation = 'LESS_THAN'
strip.inputs[1].default_value = .012
links.new(repeat.outputs[0], strip.inputs[0])
mix = nodes.new('ShaderNodeMixRGB')
mix.inputs[1].default_value = (.64, .70, .68, 1)
mix.inputs[2].default_value = (.43, .52, .50, 1)
absolute = nodes.new('ShaderNodeMath')
absolute.operation = 'ABSOLUTE'
links.new(separate.outputs['X'], absolute.inputs[0])
distance = nodes.new('ShaderNodeMath')
distance.operation = 'SUBTRACT'
links.new(absolute.outputs[0], distance.inputs[0])
distance.inputs[1].default_value = .97
band = nodes.new('ShaderNodeMath')
band.operation = 'ABSOLUTE'
links.new(distance.outputs[0], band.inputs[0])
width = nodes.new('ShaderNodeMath')
width.operation = 'LESS_THAN'
links.new(band.outputs[0], width.inputs[0])
width.inputs[1].default_value = .13
tick = nodes.new('ShaderNodeMath')
tick.operation = 'MULTIPLY'
links.new(width.outputs[0], tick.inputs[0])
links.new(strip.outputs[0], tick.inputs[1])
links.new(tick.outputs[0], mix.inputs[0])
links.new(mix.outputs[0], shader.inputs['Base Color'])
shader.inputs['Roughness'].default_value = .92
floor.data.materials.append(mat)
bpy.ops.object.camera_add()
camera = bpy.context.object
camera.parent = anchor
camera.data.type = 'ORTHO'
sc.camera = camera
sc.render.resolution_percentage = 100
sc.render.image_settings.file_format = 'PNG'
sc.render.image_settings.color_mode = 'RGB'


def sync_shape_keys(clip_name):
  if not head or not head.data.shape_keys.animation_data:
    return
  sk_anim = head.data.shape_keys.animation_data
  act = bpy.data.actions.get(clip_name)
  if act is None:
    return
  sk_anim.action = act
  for slot in act.slots:
    if slot.target_id_type == 'KEY':
      sk_anim.action_slot = slot
      break


def shoot(kind, phase, yaw, tag, width, res, target=(.23, .39, 1.30), seconds=None):
  clip_name = who + kind
  a = bpy.data.actions[clip_name]
  rig.animation_data.action = a
  sync_shape_keys(clip_name)
  first, last = a.frame_range
  frame = first + (last - first) * phase
  sc.frame_set(int(frame), subframe=frame - int(frame))
  t = frame / 100 if seconds is None else seconds
  anchor.location.y = -({'Walk': 2.8, 'Run': 5.2}.get(kind, 0)) * t
  aim = Vector(target)
  angle = math.radians(yaw)
  offset = Vector((8 * math.sin(angle), -8 * math.cos(angle), .65))
  camera.location = aim + offset
  camera.rotation_euler = (-offset).to_track_quat('-Z', 'Y').to_euler()
  camera.data.ortho_scale = width
  sc.render.resolution_x, sc.render.resolution_y = res
  sc.render.filepath = str(out / (who + '-' + tag + '.png'))
  bpy.ops.render.render(write_still=True)


if 'shoulders' in flags:
  sc.cycles.samples = 24
  for yaw in (0, 32, -32, 90, 150):
    shoot('Idle', 0, yaw, 'shoulder-' + str(yaw), 2.18, (720, 386), target=(0, 0, 1.02))
  for yaw in (0, 32):
    shoot('Idle', 0, yaw, 'rest-' + str(yaw), 3.52, (560, 500))
  for kind, phase in [('Walk', .13), ('Run', .70), ('Wave', .43)]:
    shoot(kind, phase, 32, kind, 3.52, (560, 500))

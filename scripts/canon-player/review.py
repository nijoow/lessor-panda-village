"""Render the actual new model with the same neutral studio from four angles.
Blender -b FILE.blend -P review.py -- DIRECTORY [full]. Never saves over source.
"""
import bpy,sys,math
from pathlib import Path
from mathutils import Vector as V
out=Path(sys.argv[sys.argv.index('--')+1]).resolve();out.mkdir(exist_ok=True,parents=True);args=sys.argv[sys.argv.index('--')+2:];full='full' in args
if '--glb' in args:
 source=Path(args[args.index('--glb')+1]).resolve();bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.scene.render.fps=100
 bpy.ops.import_scene.gltf(filepath=str(source));importRig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
 for ob in bpy.context.scene.objects:
  if ob.type=='MESH' and not ob.find_armature():ob.hide_render=True
 for track in importRig.animation_data.nla_tracks:track.mute=True
sc=bpy.context.scene;rig=next(o for o in sc.objects if o.type=='ARMATURE');who=rig['character']
sc.render.engine='CYCLES';sc.cycles.samples=12 if full else 8;sc.cycles.use_denoising=True;sc.cycles.device='CPU';sc.view_settings.view_transform='Standard'
sc.render.resolution_x=560;sc.render.resolution_y=540;sc.render.resolution_percentage=100
world=bpy.data.worlds.new('Studio softbox');sc.world=world;world.use_nodes=True;bg=world.node_tree.nodes.get('Background');bg.inputs[0].default_value=(.86,.88,.93,1);bg.inputs[1].default_value=.62
for pos,power,size,color in [((-3.1,-4.5,5.5),245,4.5,(1,.97,.93)),((3,-3,3.1),90,3,(.97,.98,1)),((1.7,3.1,4.9),175,3.1,(1,.95,.88))]:
 bpy.ops.object.light_add(type='AREA',location=pos);ob=bpy.context.object;ob.data.energy=power;ob.data.shape='DISK';ob.data.size=size;ob.data.color=color;ob.rotation_euler=(V((0,0,1.35))-ob.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add();cam=bpy.context.object;sc.camera=cam;cam.data.type='ORTHO';cam.data.ortho_scale=3.31
sc.render.film_transparent=True;sc.render.image_settings.file_format='PNG';sc.render.image_settings.color_mode='RGBA'
# Render on transparent for unbiased silhouette measurement; put a shadow
# on the presentation sheet later, not on the geometry or its texture.
cfg={'front':((0,-9,0),(.27,0,1.355)),'quarter':((4.8,-8,.34),(.47,.32,1.35)),'side':((9,0,0),(0,.31,1.355)),'back':((0,9,0),(.26,.3,1.355))}
for kind in (['Idle','Walk','Run','Wave','Sit','Dance','Jump'] if full else ['Idle','Walk','Run','Wave']):
 act=bpy.data.actions[who+kind];rig.animation_data.action=act;st,en=act.frame_range
 for k in (range(16) if full and kind in ('Walk','Run') else [0] if kind=='Idle' else [5]):
  t=st+(en-st)*k/16;sc.frame_set(int(t),subframe=t-int(t))
  views=cfg.keys() if kind=='Idle' else ['quarter','front','side'] if k==5 else ['quarter']
  for view in views:
   if 'wide-only' in args and view!='quarter':continue
   cam.data.ortho_scale=3.84 if view=='quarter' else 3.31
   delta,ctr=cfg[view];cam.location=V(ctr)+V(delta);cam.rotation_euler=(V(ctr)-cam.location).to_track_quat('-Z','Y').to_euler()
   sc.render.filepath=str(out/f'{who}-{kind}-{k:02}-{view}.png');bpy.ops.render.render(write_still=True)

if 'turntable' in args:
 act=bpy.data.actions[who+'Idle'];rig.animation_data.action=act;sc.frame_set(0);cam.data.ortho_scale=4.02
 for i in range(48):
  phi=i*2*math.pi/48;ctr=V((.275,.29,1.35));cam.location=ctr+V((9*math.sin(phi),-9*math.cos(phi),.35))
  cam.rotation_euler=(ctr-cam.location).to_track_quat('-Z','Y').to_euler();sc.render.filepath=str(out/f'{who}-turn-{i:02}.png');bpy.ops.render.render(write_still=True)

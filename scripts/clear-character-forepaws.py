"""Blender: apply measured movement clearance to the baked shoulder FK actions.
Run after the surface pass, giving a new output folder after --.
"""
import bpy,sys,math,json,hashlib
from pathlib import Path
from mathutils import Vector,Quaternion
out=Path(sys.argv[-1]).resolve();out.mkdir(exist_ok=True,parents=True);r=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE');who='Remi' if 'Remi' in r.name else 'Repa';assert not (out/(who+'.blend')).exists()
for a in bpy.data.actions:
 kind=a.name[len(who):];r.animation_data.action=a
 if who=='Repa' and kind!='Wave':continue
 for n,sign in [('arm.R',1),('arm.L',-1)]:
  if who=='Repa' and n=='arm.L':continue
  pb=r.pose.bones[n];b=pb.bone.matrix_local.to_quaternion()
  for layer in a.layers:
   for strip in layer.strips:
    bag=strip.channelbag(r.animation_data.action_slot)
    curves=sorted([f for f in bag.fcurves if f.data_path==pb.path_from_id('rotation_quaternion')],key=lambda f:f.array_index)
    if not curves:continue
    st,en=a.frame_range
    for keys in zip(*[f.keyframe_points for f in curves]):
     t=(keys[0].co.x-st)/(en-st);sl=lambda x:max(0,min(1,x))**2*(3-2*max(0,min(1,x)))
     # Small resting clearance on Remi's fuller torso. Keep the wave beside
     # the broad cheek instead of driving the wrist through the face.
     angle=(-4.4 if who=='Remi' else 0)+(27*sl(t/.22)*sl((1-t)/.22) if kind=='Wave' and n=='arm.R' else 0)
     turn=b.inverted()@Quaternion(Vector((0,1,0)),math.radians(sign*angle))@b
     old=Quaternion([k.co.y for k in keys]);q=turn@old;q.make_compatible(old)
     for k,v in zip(keys,q):k.co.y=v
    for f in curves:f.update()
sc=bpy.context.scene;r.animation_data.action=bpy.data.actions[who+'Idle'];sc.frame_set(0)
bpy.ops.object.select_all(action='DESELECT')
for o in sc.objects:
 if o==r or(o.type=='MESH' and o.find_armature()==r):o.select_set(True)
bpy.context.view_layer.objects.active=r;bpy.ops.wm.save_as_mainfile(filepath=str(out/(who+'.blend')))
bpy.ops.export_scene.gltf(filepath=str(out/(who+'.glb')),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='ACTIONS',export_force_sampling=True,export_frame_step=2,export_def_bones=True,export_extras=True)
print('OUTPUT',who,hashlib.sha256((out/(who+'.glb')).read_bytes()).hexdigest())

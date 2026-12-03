"""Photograph the two exported GLBs together, with a single ground shadow."""
from pathlib import Path
import math
import sys
import bpy
from mathutils import Vector

source,out=map(lambda s:Path(s).resolve(),sys.argv[-2:])
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.render.fps=100
scene.cycles.samples=48
scene.cycles.use_denoising=True
scene.view_settings.view_transform='Standard'
scene.world=bpy.data.worlds.new('Neutral fill')
scene.world.use_nodes=True
bg=next(n for n in scene.world.node_tree.nodes if n.type=='BACKGROUND')
bg.inputs[0].default_value=(.84,.91,1,1)
bg.inputs[1].default_value=.44
for who in ('Repa','Remi'):
    before=set(scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(source/(who+'.glb')))
    added=set(scene.objects)-before
    rig=next(o for o in added if o.type=='ARMATURE')
    group=bpy.data.objects.new(who+' placement',None);scene.collection.objects.link(group)
    for obj in added:
        if obj.parent is None:obj.parent=group
        if obj.type=='MESH' and obj.data.shape_keys and obj.data.shape_keys.animation_data:
            keys=obj.data.shape_keys
            for track in keys.animation_data.nla_tracks:track.mute=True
            keys.animation_data.action=None
            pose={'Smile':.32,'BrowUp':.12} if who=='Remi' else {'Smile':.24}
            for k in list(keys.key_blocks)[1:]:k.value=pose.get(k.name,0.)
    for tr in rig.animation_data.nla_tracks:tr.mute=True
    rig.animation_data.action=bpy.data.actions[who+('Idle' if who=='Repa' else 'Wave')]
    group.location=(-1.56,.03,0) if who=='Repa' else (1.29,.06,0)
    group.rotation_euler.z=math.radians(14 if who=='Repa' else -10)
scene.frame_set(77)
bpy.ops.mesh.primitive_plane_add(size=200)
plane=bpy.context.object;plane.location.z=-.003
mat=bpy.data.materials.new('Matte sage backdrop');mat.diffuse_color=(.56,.62,.60,1)
plane.data.materials.append(mat)
def area(name,pos,power,size,color):
    bpy.ops.object.light_add(type='AREA',location=pos)
    light=bpy.context.object;light.name=name;light.data.shape='DISK'
    light.data.size=size;light.data.energy=power;light.data.color=color
    light.rotation_euler=(Vector((0,0,1.1))-light.location).to_track_quat('-Z','Y').to_euler()
area('Large warm softbox',(-4.2,-5.4,7.3),650,5.,(1,.956,.90))
area('Camera fill',(4.6,-5.2,4.2),300,5.4,(.94,.96,1))
area('Ear and tail rim',(2.1,4.4,5.7),650,4.1,(1,.91,.83))
bpy.ops.object.camera_add(location=(.28,-10.4,2.84))
cam=bpy.context.object;scene.camera=cam
cam.rotation_euler=(Vector((.28,0,1.33))-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.type='ORTHO';cam.data.ortho_scale=6.55
scene.render.resolution_x=1536;scene.render.resolution_y=880;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
out.parent.mkdir(parents=True,exist_ok=True)
scene.render.filepath=str(out)
bpy.ops.render.render(write_still=True)

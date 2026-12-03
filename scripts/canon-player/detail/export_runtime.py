"""Export the saved editable portrait .blend; never join meshes in the saved source."""
import bpy,sys
from pathlib import Path
def export_rig(out,rig,head,coat):
 sc=bpy.context.scene;bpy.ops.object.select_all(action='DESELECT')
 parts=[o for o in sc.objects if o.type=='MESH' and o.find_armature()==rig and o!=head]
 for o in parts:o.select_set(True)
 who=rig['character'];bpy.context.view_layer.objects.active=coat;bpy.ops.object.join();coat.name=who+'Coat';head.name=who+'Face';head.select_set(True);rig.select_set(True)
 bpy.ops.export_scene.gltf(filepath=str(out/(who+'.glb')),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='ACTIONS',export_force_sampling=True,export_frame_step=1,export_def_bones=True,export_morph=True,export_morph_normal=True,export_tangents=True,export_try_sparse_sk=True,export_try_omit_sparse_sk=True,export_extras=True)
if __name__=='__main__':
 out=Path(sys.argv[-1]).resolve();rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
 parts=rig.children;head=next(o for o in parts if o.name.startswith('01'));coat=next(o for o in parts if o.name.startswith('05'));export_rig(out,rig,head,coat)

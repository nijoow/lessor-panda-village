"""Inspect native GLB playback and the same brush with pigment switched off."""
from pathlib import Path
import math,runpy,sys
import bpy,bmesh
from mathutils import Vector

here=Path(__file__).resolve().parent
studio=runpy.run_path(str(here.parent/'detail/render.py'))
shoot=studio['shoot'];pose=studio['setpose'];scene=studio['sc'];rig=studio['rig']
scene.cycles.samples=16
def view(angle,up=.04):
    a=math.radians(angle)
    return (8*math.sin(a),-8*math.cos(a),up)
for clip,phase in [('Idle',0),('Wave',77/184),('Walk',.25),('Run',.75)]:
    pose(clip,phase)
    for angle in (0,32,88):
        shoot(f'{clip}-{angle}',(.07,-.10,1.15),view(angle),2.52,(540,440))
    if clip=='Wave':
        for fraction in (.16,.25,.40,.53,.67,.76,.86):
            pose(clip,fraction)
            shoot(f'wave-phase-{int(fraction*100)}',(.67,-.18,1.04),view(-5),1.65,(400,340))
if 'film' in sys.argv:
    scene.cycles.samples=8
    pose('Idle',0)
    for i in range(72):
        shoot(f'turn-{i:02}',(.25,.20,1.35),view(360*i/72,.55),3.86,(432,416))
    for clip,frames in [('Idle',24),('Walk',24),('Run',24),('Wave',48)]:
        for i in range(frames):
            pose(clip,i/frames)
            shoot(f'play-{clip}-{i:02}',(.28,.02,1.35),view(9 if clip=='Wave' else 0),3.55,(432,416))
pose('Idle',0)
coat=next(o for o in scene.objects if o.type=='MESH' and o.find_armature()==rig and not o.data.shape_keys)
evaluated=coat.evaluated_get(bpy.context.evaluated_depsgraph_get())
m=bpy.data.meshes.new_from_object(evaluated,preserve_all_data_layers=True,depsgraph=bpy.context.evaluated_depsgraph_get())
bm=bmesh.new();bm.from_mesh(m);uv=bm.loops.layers.uv.active
remove=[f for f in bm.faces if not all(974<l[uv].uv.x*2048<2041 and 1161<(1-l[uv].uv.y)*2048<1471 for l in f.loops)]
bmesh.ops.delete(bm,geom=remove,context='FACES');assert len(bm.faces)>3000
bm.to_mesh(m);bm.free();m.update()
for o in scene.objects:
    if o.type=='MESH':o.hide_render=True
obj=bpy.data.objects.new('Isolated brush from exported skin',m);scene.collection.objects.link(obj);obj.matrix_world=coat.matrix_world.copy()
original=m.materials[0]
clay=original.copy();shader=next(n for n in clay.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
color=shader.inputs['Base Color']
for link in list(color.links):clay.node_tree.links.remove(link)
color.default_value=(.68,.38,.16,1)
for name,mat in [('color',original),('clay',clay)]:
    m.materials[0]=mat
    for angle in (0,45,90,145,210,275):
        shoot(f'tail-{name}-{angle}',(.80,.80,.78),view(angle,.18),2.14,(460,360))

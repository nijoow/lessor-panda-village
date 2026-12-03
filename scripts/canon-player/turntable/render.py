"""Render the exported character around a full orbit plus polar inspection views."""
from pathlib import Path
import math
import runpy
import sys
from mathutils import Vector

studio = runpy.run_path(str(Path(__file__).resolve().parents[1] / "detail/render.py"))
shoot = studio["shoot"]
scene = studio["sc"]
studio["setpose"]("Idle", 0)
studio["expression"]({})
scene.cycles.samples = 10
center = (.24, .22, 1.35)
def orbit(label, yaw, pitch, size=3.85, resolution=(450, 450), target=center):
    angle, elevation = map(math.radians, (yaw, pitch))
    distance = 8 * math.cos(elevation)
    direction = (distance*math.sin(angle), -distance*math.cos(angle), 8*math.sin(elevation))
    shoot(label, target, direction, size, resolution)

def hand_portrait():
    studio["setpose"]("Wave", .50)
    coat = next(o for o in scene.objects if o.type=="MESH" and not o.data.shape_keys)
    uv = coat.data.uv_layers.active.data
    ids = set()
    for loop in coat.data.loops:
        u,v = uv[loop.index].uv
        if 8 <= 2048*u <= 405 and 1845 <= 2048*(1-v) <= 2037:
            i = loop.vertex_index
            p = coat.data.vertices[i].co
            if p.x > .3 and p.z > .5:
                ids.add(i)
    assert len(ids)>300
    import bpy
    evaluated = coat.evaluated_get(bpy.context.evaluated_depsgraph_get())
    world = evaluated.matrix_world
    verts = evaluated.data.vertices
    middle = sum((world @ verts[i].co for i in ids),Vector()) / len(ids)
    normal = world.to_3x3() @ sum((verts[i].normal for i in ids),Vector()).normalized()
    scene.cycles.samples = 32
    shoot("paw",middle,normal.normalized()*6,.59,(590,510))
    studio["setpose"]("Idle",0)

if "hand" in sys.argv:
    hand_portrait()
    sys.exit(0)
for pitch in (-29, 4, 36):
    for yaw in range(0, 360, 30):
        orbit(f"view-{pitch:+03}-{yaw:03}", yaw, pitch)
for pitch in (-89.9, 89.9):
    orbit("sole" if pitch < 0 else "crown", 0, pitch)
if "film" in sys.argv:
    scene.cycles.samples = 12
    for frame in range(90):
        yaw = frame * 4
        orbit(f"film-{frame:03}", yaw, 7 + 11*math.sin(math.radians(yaw)), 3.85, (520, 520))
if "proof" in sys.argv:
    scene.cycles.samples = 24
    for action, phase, yaw, pitch in (("Wave",.51,-9,4),("Sit",.25,128,11),
                                      ("Dance",.18,-150,-10),("Run",.41,85,3)):
        studio["setpose"](action,phase)
        orbit("pose-"+action,yaw,pitch,3.72,(650,650))
    studio["setpose"]("Idle",0)
    orbit("face-oblique",32,8,2.41,(900,760),(.01,-.09,2.0))
    orbit("close-feet",16,-7,1.55,(740,420),(.02,-.12,.22))
    hand_portrait()

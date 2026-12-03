"""Sample the native tail's circumferential UVs at visible MASTER coordinates."""
import bpy, json, sys
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
who=rig['character']
scale=(524 if who=='Remi' else 516)/2.7
cx,floor=(269,619) if who=='Remi' else (273,606)
tail=next(o for o in rig.children if o.name.startswith('07'))
def build(o):
    mesh=o.data
    mesh.calc_loop_triangles()
    return BVHTree.FromPolygons([v.co for v in mesh.vertices],[t.vertices[:] for t in mesh.loop_triangles],all_triangles=True)
tree=build(tail)
others=[build(o) for o in rig.children if o.type=='MESH' and o!=tail]
samples=[]
for y in range(350,600,3):
    for x in range(332,604,3):
        ray=Vector(((x-cx)/scale,-4,(floor-y)/scale))
        direction=Vector((0,1,0))
        p,_,idx,dist=tree.ray_cast(ray,direction,8)
        if p is None or any(tr.ray_cast(ray,direction,dist-.001)[0] is not None for tr in others):
            continue
        tri=tail.data.loop_triangles[idx]
        pos=[tail.data.vertices[i].co for i in tri.vertices]
        tex=[tail.data.uv_layers.active.data[i].uv.to_3d() for i in tri.loops]
        uv=barycentric_transform(p,*pos,*tex)
        u=(uv.x*2048-975.5)/1064
        v=((1-uv.y)*2048-1168.5)/299
        if 0<=u<=1 and 0<=v<=1:samples.append([x,y,round(u,6),round(v,6)])
out=Path(sys.argv[-1]);out.mkdir(parents=True,exist_ok=True)
(out/(who+'-tail.json')).write_text(json.dumps(samples,separators=(',',':')))
print(who,len(samples))

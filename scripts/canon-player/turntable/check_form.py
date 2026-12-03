"""Inspect all parts that changed in v6 in evaluated action poses."""
from pathlib import Path
import json
import sys

import bpy
from mathutils.bvhtree import BVHTree

rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
who=rig['character']
parts={int(o.name[:2]):o for o in rig.children if o.type=='MESH'}
head, ears, coat, tail = (parts[i] for i in (1,3,5,7))
def polygons(mesh):return [tuple(p.vertices) for p in mesh.polygons]
def tree(points,faces):return BVHTree.FromPolygons(points,faces)
def folds(bvh,fs):
    return sum(1 for i,j in bvh.overlap(bvh) if i<j and set(fs[i]).isdisjoint(fs[j]))
def sampled(ob,graph):return [v.co.copy() for v in ob.evaluated_get(graph).data.vertices]
shell_tags=head['sculpt_parts'].split(' | ')
attr=head.data.attributes['sculpt_part'].data
shell=[p.vertices[:] for p in head.data.polygons if shell_tags[attr[p.index].value] in ('coat','crown','lip rolls','oral cavity')]
tail_faces,coat_faces,ear_faces=map(polygons,(tail.data,coat.data,ears.data))
uv=tail.data.uv_layers.active.data
# The base is embedded in the pelvis. Test the exposed outer two thirds.
brush=[p.vertices[:] for p in tail.data.polygons if min(uv[i].uv.x for i in p.loop_indices)*2048>(975.5+.34*1064)]
assert len(brush)>1500
out={}
for clip in ('Idle','Walk','Run','Wave','Dance','Jump','SitDown','Sit','StandUp'):
    action=bpy.data.actions[who+clip];rig.animation_data.action=action
    a,b=action.frame_range
    samples=64
    result={'tailSelf':0,'bodySelf':0,'earSelf':0,'headSelf':0,'distalBody':0,'distalHead':0,'minBrushZ':99.,'minPawZ':99.,'samples':samples}
    for i in range(samples):
        frame=a+(b-a)*i/samples
        bpy.context.scene.frame_set(int(frame),subframe=float(frame)%1)
        graph=bpy.context.evaluated_depsgraph_get()
        h,e,c,t=[sampled(o,graph) for o in (head,ears,coat,tail)]
        ct,tt,et=[tree(pos,fs) for pos,fs in ((c,coat_faces),(t,tail_faces),(e,ear_faces))]
        ht=tree(h,shell);dist=tree(t,brush)
        for key,bvh,fs in [('tailSelf',tt,tail_faces),('bodySelf',ct,coat_faces),('earSelf',et,ear_faces)]:
            result[key]=max(result[key],folds(bvh,fs))
        if i%8==0:result['headSelf']=max(result['headSelf'],folds(ht,shell))
        result['distalBody']+=int(bool(dist.overlap(ct)))
        result['distalHead']+=int(bool(dist.overlap(ht)))
        result['minBrushZ']=min(result['minBrushZ'],*(v.z for v in t))
        result['minPawZ']=min(result['minPawZ'],*(v.z for v in c))
    out[clip]=result
path=Path(sys.argv[-1]);path.write_text(json.dumps(out,indent=2)+'\n')
print(who,out,flush=True)
for clip,metrics in out.items():
    for field in ('tailSelf','bodySelf','earSelf','headSelf','distalBody','distalHead'):
        assert metrics[field]==0, (who,clip,field,metrics[field])
    assert metrics['minBrushZ']>=0,(who,clip,metrics['minBrushZ'])

"""Measure visible skin contact and projected pad area on the reference-facing side."""
import json
import sys
from pathlib import Path
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

scene=bpy.context.scene
rig=next(o for o in scene.objects if o.type=='ARMATURE')
who=rig['character'];parts={int(o.name[:2]):o for o in rig.children if o.type=='MESH'}
pads,coat=parts[8],parts[5]
labels=pads['sculpt_parts'].split(' | ')
names=[labels[t.value] for t in pads.data.attributes['sculpt_part'].data]
assert len(labels)==16
def sample(pose,phase,direction):
    action=bpy.data.actions[who+pose];rig.animation_data.action=action
    a,b=action.frame_range;t=a+phase*(b-a)
    scene.frame_set(int(t),subframe=t%1)
    graph=bpy.context.evaluated_depsgraph_get()
    p=[v.co.copy() for v in pads.evaluated_get(graph).data.vertices]
    trees=[BVHTree.FromObject(o,graph) for o in rig.children if o.type=='MESH' and o!=pads]
    row=Vector((1,0,0))
    col=direction.cross(row)
    result={}
    for label in labels:
        if (pose=='Wave' and not label.startswith('palm.R.')) or (direction.z>.9 and not label.startswith('sole.')):continue
        if direction.y>.9 and not label.startswith('palm.'):continue
        polys=[f.vertices[:] for f in pads.data.polygons if names[f.index]==label]
        verts={k for f in polys for k in f};tree=BVHTree.FromPolygons(p,polys)
        x0,x1=min(p[k].dot(row)for k in verts),max(p[k].dot(row)for k in verts)
        y0,y1=min(p[k].dot(col)for k in verts),max(p[k].dot(col)for k in verts)
        seen=total=0
        for i in range(26):
            for j in range(26):
                origin=row*(x0+(i+.5)*(x1-x0)/26)+col*(y0+(j+.5)*(y1-y0)/26)-direction*5
                hit,_,_,distance=tree.ray_cast(origin,direction,10)
                if hit is None:continue
                total+=1
                if not any(other.ray_cast(origin,direction,distance-.00001)[0] is not None for other in trees):seen+=1
        result[label]=round(seen/max(1,total),4)
    return result
def pad_strain():
    polys=[f for f in pads.data.polygons if names[f.index]=='palm.R.0']
    ids=sorted({i for f in polys for i in f.vertices})
    rest=np.array([pads.data.vertices[i].co[:] for i in ids])
    lengths=np.linalg.svd(rest-rest.mean(axis=0),compute_uv=False)[:2]
    wave=bpy.data.actions[who+'Wave'];rig.animation_data.action=wave
    peak=0
    for phase in np.linspace(0,1,33):
        t=float(wave.frame_range[1]*phase)
        scene.frame_set(int(t),subframe=t%1)
        evaluated=pads.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
        pos=np.array([evaluated.vertices[i].co[:] for i in ids])
        new=np.linalg.svd(pos-pos.mean(axis=0),compute_uv=False)[:2]
        peak=max(peak,float(np.max(np.abs(new/lengths-1))))
    return peak
report={'sole':sample('Idle',0,Vector((0,0,1))),
        'restFront':sample('Idle',0,Vector((0,1,0))),
        'waveFront':sample('Wave',.50,Vector((0,1,0))), 'maxWavePadStrain':pad_strain()}
Path(sys.argv[-1]).write_text(json.dumps(report,indent=2)+'\n');print(who,report)
assert min(report['sole'].values())>.76,report
assert max(report['restFront'].values())<.015,report
assert min(report['waveFront'].values())>.70,report
assert report['maxWavePadStrain']<.02,report

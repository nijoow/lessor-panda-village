"""Fit the 3+1 cushions to each character's actual bent foot and hand surfaces."""
import math
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'detail'))
from surface import Surface

def rebuild_cushions(coat,old,rig,remi,palm_u=.318):
    mesh=coat.data
    mesh.calc_loop_triangles()
    triangles=list(mesh.loop_triangles)
    uv=mesh.uv_layers.active.data
    coords=[v.co.copy() for v in mesh.vertices]
    normals=[v.normal.copy() for v in mesh.vertices]
    paws={}
    soles={}
    for side in ('L','R'):
        s=-1 if side=='L' else 1
        hand_tris=[];hand_uv=[];foot_tris=[]
        for t in triangles:
            ids=tuple(t.vertices)
            if any(s*coords[i].x<.05 for i in ids):continue
            if all(p.z<.26 for p in (coords[i] for i in ids)):foot_tris.append(ids)
            mapped=[((uv[i].uv.x*2048-1032.5)/1007,((1-uv[i].uv.y)*2048-774.5)/373) for i in t.loops]
            if all(-.002<u<1.002 and .51<v<1.002 for u,v in mapped):
                a,b,c=np.asarray(mapped);basis=np.column_stack((b-a,c-a))
                if abs(np.linalg.det(basis))>1e-9:
                    hand_uv.append((a,np.linalg.inv(basis)))
                    hand_tris.append(ids)
        soles[side]=(BVHTree.FromPolygons(coords,foot_tris,all_triangles=True),foot_tris)
        paws[side]=(np.array([a for a,_ in hand_uv]),np.array([b for _,b in hand_uv]),hand_tris)
    def skin(ids,b):
        mix={}
        for i,w in zip(ids,b):
            for g in mesh.vertices[i].groups:
                joint=coat.vertex_groups[g.group].name
                mix[joint]=mix.get(joint,0)+max(0,float(w))*g.weight
        top=sorted(mix,key=mix.get,reverse=True)[:4];total=sum(mix[k] for k in top)
        return {k:mix[k]/total for k in top if mix[k]>1e-9}
    def contact(name,side,u,v):
        if name=='sole':
            s=-1 if side=='L' else 1
            scale=.972 if remi else 1.025
            ox=s*.387*(.963 if remi else 1.)
            dx,dy=s*scale*u,scale*v-.01
            a=s*.135
            x=ox+dx*math.cos(a)-dy*math.sin(a)
            y=.01+dx*math.sin(a)+dy*math.cos(a)
            tree,indices=soles[side]
            hit,_,index,_=tree.ray_cast(Vector((x,y,-.75)),Vector((0,0,1)),1.25)
            if hit is None:raise ValueError((side,u,v,'sole outside footprint'))
            ids=indices[index]
            basis=barycentric_transform(hit,*[coords[i] for i in ids],
                                        Vector((1,0,0)),Vector((0,1,0)),Vector((0,0,1)))
            return hit,Vector((0,0,-1)),skin(ids,basis)
        origins,inverses,indices=paws[side]
        bc=np.einsum('nij,nj->ni',inverses,np.array((u,v))-origins)
        weights=np.column_stack((1-bc.sum(axis=1),bc))
        n=int(np.argmax(weights.min(axis=1)))
        if weights[n].min()<-.004:raise ValueError((side,u,v,'palm outside UV island'))
        b=np.maximum(0.,weights[n]);b/=sum(b);ids=indices[n]
        p=sum((coords[i]*float(w) for i,w in zip(ids,b)),Vector())
        normal=sum((normals[i]*float(w) for i,w in zip(ids,b)),Vector()).normalized()
        return p,normal,skin(ids,b)
    form=Surface()
    layouts={
        'sole':[(0,-.116,.133,.107),(-.136,-.310,.052,.061),(0,-.342,.057,.065),(.136,-.310,.052,.061)],
        'palm':[(palm_u,.744,.075,.078),(palm_u-.086,.858,.033,.040),(palm_u,.883,.038,.043),(palm_u+.086,.858,.033,.040)],
    }
    for name,layout in layouts.items():
        for side in ('L','R'):
            for digit,(cx,cy,rx,ry) in enumerate(layout):
                label=f'{name}.{side}.{digit}'
                def point(q,v,depth):
                    if digit==0:
                        # Gently pinched lower edge of the large metacarpal pad.
                        heel=1 if name=='sole' else -1
                        v-=heel*.17*math.exp(-(q/.29)**2)*max(0,heel*v)**2
                    hit,normal,weights=contact(name,side,cx+q*rx,cy+v*ry)
                    if name=='sole' and depth>0:
                        # Compression in the load-bearing centre, full rolled
                        # edge on the curved toe bed. Never flatten an entire
                        # ring to the same depth as the neighbouring surface.
                        depth=min(.016,max(.001,hit.z-.00045))*depth/.016
                    return hit+normal*depth,weights
                def paint(q,v):
                    return ((8.5+(.5+.499*q)*396)/2048,1-(1845.5+(.5+.499*v)*191)/2048)
                previous=None
                for radius,depth in [(1,-.003),(.982,.001),(.91,.0055),(.72,.012),(.45,.015),(.18,.016)]:
                    row=[];us=[]
                    for j in range(36):
                        a=j*math.tau/36;q=radius*math.cos(a);v=radius*math.sin(a)
                        p,w=point(q,v,depth if not digit else depth*.86)
                        row.append(form.v(p,w,label));us.append(paint(q,v))
                    if previous is None:
                        p,w=point(0,0,-.008)
                        form.cap(row,p,w,label,us,paint(0,0))
                    else:form.bridge(previous,row,previous_uv,us)
                    previous,previous_uv=row,us
                p,w=point(0,0,.016 if not digit else .014)
                form.cap(previous,p,w,label,previous_uv,paint(0,0))
    oldname=old.name
    bpy.data.objects.remove(old,do_unlink=True)
    return form.finish(oldname,coat.data.materials[0],rig)

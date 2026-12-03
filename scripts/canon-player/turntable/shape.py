"""Sculpt the v5 character in place in memory, then save a new native master."""
import hashlib
import json
import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

def smooth(a, b, x):
    t = min(1., max(0., (x - a) / (b - a)))
    return t*t*(3.-2.*t)

def gaussian(x, width):
    return math.exp(-(x/width)**2)

def coords(collection):
    values = np.empty(len(collection)*3, dtype=np.float32)
    collection.foreach_get('co', values)
    return values.reshape(-1,3)

def apply_coords(group, values):
    group.foreach_set('co', np.ascontiguousarray(values, dtype=np.float32).ravel())

def sculpt_head(ob, trace, remi):
    mesh = ob.data
    keys = mesh.shape_keys.key_blocks
    base = coords(keys[0].data)
    offsets = np.zeros_like(base)
    tags = ob['sculpt_parts'].split(' | ')
    part = mesh.attributes['sculpt_part'].data
    skin = [p for p in mesh.polygons if tags[part[p.index].value] in ('coat','crown')]
    vertices = {i for p in skin for i in p.vertices}
    tree = BVHTree.FromPolygons(base.tolist(), [p.vertices[:] for p in skin])
    cx, floor, scale = (269,619,524/2.7) if remi else (273,606,516/2.7)
    xs = np.arange(-.54,.56,.006)
    tops = []
    for x in xs:
        rays = [tree.ray_cast(Vector((x,y,3.2)),Vector((0,0,-1)))[0]
                for y in np.linspace(-.24,.24,15)]
        tops.append(max(p.z for p in rays if p is not None))
    # The original drawing provides the front edge. At other depths the
    # fur flows backward from the parting and wraps into the side of the head.
    for i in vertices:
        x,y,z = map(float,base[i])
        side = 1 if x>=0 else -1
        artx = cx + x*scale
        if z>2.38:
            end = 302 if remi else 343
            weight = smooth(198,217,artx)*(1-smooth(end-6,end+8,artx))
            weight *= smooth(2.38,2.49,z)*math.exp(-((y+.006)/.26)**4)
            samplex = x + (.15 if x<.01 else -.12)*y
            shape = (floor+2-np.interp(cx+samplex*scale,range(1000),trace['top']))/scale
            relief = np.clip(shape-np.interp(samplex,xs,tops),-.097,.13)
            offsets[i,2] += weight*relief
            offsets[i,1] += .16*weight*max(0.,relief)
        # Hand-placed short locks on the ruff. The growth direction changes
        # from diagonally back at the temple to down at the collar. Compact
        # support avoids horizontal rings around the scalp.
        centerx = .042 if remi else 0.
        xx = x-centerx
        az = math.atan2(y,abs(xx)) if abs(xx)+abs(y) else 0
        if abs(xx)<.27 or z<1.23 or z>2.47:
            continue
        dz = .027 if remi else 0
        locks = [
            (-.10,2.177,.31,.150,.057),(.02,1.961,.34,.161,.077),
            (-.045,1.722,.30,.143,.072),(.16,1.533,.35,.129,.056),
            (.54,2.093,.36,.178,.038),(.69,1.808,.39,.183,.044),
            (.79,1.538,.36,.162,.042),
        ]
        for angle, height, span, length, protrusion in locks:
            s = (az-angle-.19*(height+dz-z)/length)/span
            if abs(s)>=1:continue
            top = height + dz + .061*s-.030*s*s
            t = (top-z)/length
            if not 0<t<1:continue
            crest = .53-.045*s
            lift = (smooth(0,crest,t) if t<crest else 1-smooth(crest,1,t))
            lift *= (1-smooth(0,1,abs(s)/max(.45,1-.44*t))) * (.71*protrusion)
            radial = math.hypot(xx,y)
            offsets[i,0] += xx/radial*lift
            offsets[i,1] += y/radial*lift + .11*lift
            offsets[i,2] -= .15*lift
        # A small inward sweep at the nape gives the rear bust a narrower
        # neck and removes the shelf that read as a horizontal ledge in v5.
        nape = smooth(.23,.68,y)*gaussian(z-1.462,.188)
        offsets[i,1] -= .064*nape
        offsets[i,2] += .026*nape
    normals = [n.vector.copy() for n in mesh.corner_normals]
    for key in keys:
        apply_coords(key.data, coords(key.data)+offsets)
    apply_coords(mesh.vertices,base+offsets)
    mesh.update()
    # Retain the keyed eye/lip normals. The shaped coat takes its normal
    # from its new geometry so the highlight follows the direction of growth.
    altered = np.linalg.norm(offsets,axis=1)>1e-5
    result=[]
    for loop in mesh.loops:
        i=loop.vertex_index
        if not altered[i]:
            result.append(normals[loop.index])
        elif base[i,2]>2.38:
            result.append((0,0,0))
        else:
            result.append(mesh.vertices[i].normal.lerp(normals[loop.index],.83).normalized())
    mesh.normals_split_custom_set(result)
    return int(altered.sum())

def sculpt_ears(ob):
    m=ob.data
    assert len(m.vertices)==2*(11*52+2)
    for side in range(2):
        first=side*574
        center=m.vertices[first+572].co.copy()
        sign=-1 if side==0 else 1
        for i in range(574):
            v=m.vertices[first+i]
            ring=i//52 if i<572 else (0 if i==572 else 10)
            x,y,z=v.co
            uplift=smooth(center.z-.13,center.z+.37,z)
            # Taper the back of the pinna into a thinner rolling outer edge.
            trim=(.132,.107,.081,.034,.014,.005,0,0,0,0,0)[ring]
            v.co.y-=trim*(.45+.55*uplift)
            v.co.y+=.049*uplift + (0,0,0,0,0,-.012,-.022,.006,.041,.053,.056)[ring]
            v.co.x+=sign*.027*uplift
            v.co.z+=.016*uplift
    m.update()

def sculpt_tail(ob):
    mesh=ob.data
    positions=coords(mesh.vertices).astype(float)
    count=69
    assert len(positions)==count*48+2
    # There is one root-cap centre inserted between the second and third
    # construction stages. Identify the regular rings from their UV stations.
    uv=mesh.uv_layers.active.data
    by_station={}
    for face in mesh.polygons:
        if len(face.vertices)!=4:continue
        for li,vi in zip(face.loop_indices,face.vertices):
            u,v=uv[li].uv
            by_station.setdefault(round(u,6),set()).add(vi)
    rings=[sorted(indices) for _,indices in sorted(by_station.items())]
    assert len(rings)==count and all(len(row)==48 for row in rings)
    centers=np.array([positions[row].mean(axis=0) for row in rings])
    def unit(vector):return vector/np.linalg.norm(vector)
    moved=positions.copy()
    length=np.r_[0.,np.cumsum(np.linalg.norm(np.diff(centers,axis=0),axis=1))]
    length/=length[-1]
    for j,row in enumerate(rings):
        t=length[j]
        old=positions[row]-centers[j]
        ey=unit(old[0]);ex=unit(old[12])
        tangent=unit(centers[min(count-1,j+1)]-centers[max(0,j-1)])
        authored=unit(np.cross(ex,ey))
        weight=.78*(1-smooth(.40,.79,t))
        axis=unit((1-weight)*authored+weight*tangent)
        new_y=unit(np.array((0.,1.,0.))-axis*axis[1])
        new_x=unit(np.cross(new_y,axis))
        # Preserve the broad orange tip. Fullness is concentrated where the
        # brush leaves the pelvis and where its underside turns upward.
        extra=(.047+.085*gaussian(t-.24,.23))*(1-smooth(.46,.86,t))
        radius=np.linalg.norm(old,axis=1).mean()
        factor=1+extra/radius
        c=centers[j]+np.array((-.022*smooth(.18,.72,t),
                               -.129*smooth(.05,.74,t),
                               .035*gaussian(t-.32,.255)
                               +.201*smooth(0,.19,t)*(1-smooth(.51,.90,t))))
        ring=c+np.outer(old@ex,new_x)*factor+np.outer(old@ey,new_y)*(1+.88*(factor-1))
        # A brush rests on the outer guard hairs; keep a rounded underside
        # rather than clipping every low vertex to a flat ground plane.
        excess=max(0.,.042-ring[:,2].min())
        if excess:ring[:,2]+=excess*np.exp(-((ring[:,2]-ring[:,2].min())/.23)**2)
        moved[row]=ring
    caps=sorted(set(range(len(positions)))-set(i for row in rings for i in row))
    for cap in caps:
        j=0 if np.linalg.norm(positions[cap]-centers[0])<.16 else -1
        moved[cap]+=moved[rings[j]].mean(axis=0)-centers[j]
    apply_coords(mesh.vertices,moved);mesh.update()
    return round(float(np.linalg.norm(moved[rings[10]]-moved[rings[10]].mean(axis=0),axis=1).mean()),4)

def sculpt_axilla(ob,remi):
    mesh=ob.data
    uv=mesh.uv_layers.active.data
    levels={}
    around={}
    for loop in mesh.loops:
        u,v=uv[loop.index].uv
        x,y=u*2048,(1-v)*2048
        if 1032<=x<=2040 and 774<=y<=1148:
            levels[loop.vertex_index]=round((y-774.5)/373,3)
            around[loop.vertex_index]=(x-1032.5)/1007
    # The v5 skin swings cleanly from the existing shoulder pivot. Give the
    # lowest socket loops clearance against the rib cage as the arm advances.
    # These two distances were fitted against both arms in all nine clips.
    for vert in mesh.vertices:
        x,y,z=vert.co
        level=levels.get(vert.index,-1.)
        mask=smooth(.27,.46,abs(x))*math.exp(-(y/.41)**4)
        fade=1. if level<0 else max(0.,1-level/.36)**1.45
        hollow=mask*gaussian(z-.906,.132)*fade
        collar=(mask*smooth(-.12,.09,level)*(1-smooth(.14,.36,level))
                *gaussian(z-.964,.11) if level>=0 else 0.)
        vert.co.x+=math.copysign(1,x)*(-.035*hollow+.024*collar)
        # The metacarpal pad belongs to the paw. End the forearm roll at
        # the wrist before the pad begins, so waving cannot shear its face.
        if level>.501:
            side='R' if x>0 else 'L'
            paw=ob.vertex_groups['paw.'+side]
            hand=smooth(.50,.65,level)
            if remi:
                # Her bow-side cheek sits closer to the raised wrist.
                # Support the pad, then ease back into the original roll
                # across the sides and dorsum instead of stiffening the cuff.
                support=1-smooth(.095,.265,abs(around[vert.index]-.318))
                old_hand=sum(g.weight for g in vert.groups if g.group==paw.index)
                hand=old_hand+(hand-old_hand)*support
            remaining=[(g.group,g.weight) for g in vert.groups if g.group!=paw.index and g.weight>1e-8]
            total=sum(w for _,w in remaining)
            if total:
                for group,w in remaining:
                    if hand>=1:ob.vertex_groups[group].remove([vert.index])
                    else:ob.vertex_groups[group].add([vert.index],(1-hand)*w/total,'REPLACE')
                paw.add([vert.index],hand,'REPLACE')
    mesh.update()

def sculpt_feet(ob,remi):
    mesh=ob.data
    bm=bmesh.new();bm.from_mesh(mesh)
    # Double the resolution of the toe box where the dorsal crest turns
    # downward. Working above the sole preserves the planted-foot landmarks.
    edges=[e for e in bm.edges if all(.026<v.co.z<.245 and v.co.y<-.075 for v in e.verts)]
    bmesh.ops.subdivide_edges(bm,edges=edges,cuts=1,use_grid_fill=True)
    # At the transition into the coarse shin, resolve the few five-sided
    # faces explicitly so the GLB carries valid MikkTSpace tangents.
    transitions=[f for f in bm.faces if len(f.verts)>4]
    bmesh.ops.triangulate(bm,faces=transitions)
    bm.to_mesh(mesh);bm.free();mesh.update()
    uv=mesh.uv_layers.active.data
    tags={}
    for loop in mesh.loops:
        pu,pv=uv[loop.index].uv
        x,y=pu*2048,(1-pv)*2048
        if 8<=x<=960 and 1163<=y<=1469:
            tags[loop.vertex_index]=((x-8.5)/951,(y-1163.5)/305)
    for i,(u,v) in tags.items():
        p=mesh.vertices[i].co
        weight=smooth(.033,.079,p.z)*(1-smooth(.165,.228,p.z))*smooth(.16,.36,-p.y)
        q=(u-.75)/.126
        depress=gaussian(abs(q)-.47,.13)
        digits=gaussian(q,.30)+.80*gaussian(abs(q)-.89,.29)
        # Blend the leading edge into a broad toe arc. Deep forward
        # notches produce a claw-like outline when viewed from underneath.
        yrows=[(.008,-.178,.20),(.018,-.181,.266),(.041,-.183,.316),
               (.074,-.184,.341),(.112,-.177,.353),(.157,-.154,.343),
               (.196,-.108,.319),(.227,-.063,.293),(.253,-.039,.283)]
        zz=.59*(1-v)
        yc=np.interp(zz,[r[0] for r in yrows],[r[1] for r in yrows])
        ry=np.interp(zz,[r[0] for r in yrows],[r[2] for r in yrows])
        dy=math.sin(u*math.tau)
        profile=yc+ry*(.972 if remi else 1.025)*math.copysign(abs(dy)**.91,dy)
        sign=1 if p.x>0 else -1
        angle=sign*.135*(1-smooth(.15,.33,zz))
        hip=sign*.387*(.963 if remi else 1.)
        edge=.01+(profile-.01+(p.x-hip)*math.sin(angle))/math.cos(angle)
        p.y+=weight*(edge+.015*depress-.008*digits-p.y)
        p.z+=weight*(.012*digits-.007*depress)
    mesh.update()

def main():
    args=sys.argv[sys.argv.index('--')+1:]
    measured,paint,out=map(lambda s:Path(s).resolve(),args)
    scene=bpy.context.scene
    rig=next(o for o in scene.objects if o.type=='ARMATURE')
    who=rig['character']
    native=Path(bpy.data.filepath)
    prior=json.loads(native.with_name(who+'-detail.json').read_text())
    digest=hashlib.sha256(native.read_bytes()).hexdigest()
    assert digest==prior['nativeBlendSHA256']
    out.mkdir(parents=True,exist_ok=True)
    target=out/(who+'.blend')
    if target.exists():raise FileExistsError(target)
    parts={int(o.name[:2]):o for o in rig.children if o.type=='MESH'}
    trace=json.loads((measured/(who+'-trace.json')).read_text())
    changed=sculpt_head(parts[1],trace,who=='Remi')
    sculpt_ears(parts[3]);sculpt_axilla(parts[5],who=='Remi');sculpt_feet(parts[5],who=='Remi')
    sys.dont_write_bytecode=True
    sys.path.insert(0,str(Path(__file__).resolve().parent))
    from pads import rebuild_cushions
    rebuild_cushions(parts[5],parts[8],rig,who=='Remi')
    radius=sculpt_tail(parts[7])
    mat=parts[1].data.materials[0]
    for n in mat.node_tree.nodes:
        if n.type!='TEX_IMAGE' or not n.image:continue
        kind=next((k for k in ('normal','orm','color') if k in n.image.name.lower()),None)
        if not kind:raise RuntimeError(n.image.name)
        old=n.image;cs=old.colorspace_settings.name
        n.image=bpy.data.images.load(str(paint/(who+'-'+kind+'.png')),check_existing=False)
        n.image.colorspace_settings.name=cs;n.image.pack()
        if old.users==0:bpy.data.images.remove(old)
    rig['publication']='Turntable v6'
    scene.frame_set(0)
    bpy.ops.wm.save_as_mainfile(filepath=str(target))
    meta={'character':who,'morphs':prior['morphs'],'sourceV5':digest,
          'nativeBlendSHA256':hashlib.sha256(target.read_bytes()).hexdigest(),
          'headVerticesChanged':changed,'proximalTailRadius':radius}
    (out/(who+'-detail.json')).write_text(json.dumps(meta,indent=2)+'\n')
    print(who,changed,radius,flush=True)

if __name__=='__main__':main()

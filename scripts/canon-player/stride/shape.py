"""Fit a hanging plush arm under each cheek, starting from the latest v8 master."""
import math
from pathlib import Path
import sys
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT/'polish'))
from model import LEVELS, assign, ring_layout, smooth
sys.path.insert(0, str(ROOT/'turntable'))
from pads import rebuild_cushions

PALM = .284
def arm_spine(t, remi):
    points = np.array([[.572,.009,1.147], [.668,.055,.970],
                       [.735,.037,.711], [.707,-.087,.495]])
    if remi:
        points[:,0] -= [.014,.015,.017,.019]
        points[:,2] += [.002,.012,.029,.037]
    a,b,c,d = points
    return (1-t)**3*a + 3*(1-t)**2*t*b + 3*(1-t)*t*t*c + t**3*d

def arm_section(t, u, remi):
    center=arm_spine(t,remi)
    axis=arm_spine(t+.0001,remi)-arm_spine(t-.0001,remi)
    axis/=np.linalg.norm(axis)
    side=np.array([1.,0.,0.])-axis*axis[0]
    side/=np.linalg.norm(side)
    depth=np.cross(side,axis)
    stations=[0,.12,.27,.43,.54,.66,.76,.84,.9,.953,.986,1]
    radii=[.144,.149,.149,.144,.138,.132,.141,.150,.141,.114,.068,0]
    radius=np.interp(t,stations,radii)*(.966 if remi else 1)
    theta=u*math.tau
    x,y=math.cos(theta),math.sin(theta)
    # The medial palm is flatter where it rests against the rib cage.
    # The hand follows the hanging humerus; neither the cuff nor elbow is a ball.
    pinch=.15*smooth(.23,.68,t)*max(-x,0)**2
    return center+radius*((x+pinch)*side+1.09*y*depth)

def refit(coat,rig,remi):
    mesh=coat.data
    chart,links=ring_layout(coat)
    coords=np.array([v.co[:] for v in mesh.vertices])
    new=coords.copy()
    joints={}
    for name,sg in [('R',1),('L',-1)]:
        rows={t:sorted((i for i,(_,ring) in chart.items() if ring==t and coords[i,0]*sg>0),
                       key=lambda i:chart[i][0]) for t in LEVELS}
        assert all(len(row)==30 for row in rows.values())
        dock={i:next(j for j in links[i] if j not in chart) for i in rows[0]}
        socket=list(dock.values())
        old=coords[socket]
        # Orient the shoulder opening mostly downward, rather than stretching a
        # lateral sleeve out of the ribs and turning it vertical at the elbow.
        points=[]
        for i in rows[0]:
            p=arm_section(0,chart[i][0],remi)
            p[0]*=sg
            points.append(p)
        correction=np.asarray(points)-old
        for i,(x,y,z) in enumerate(coords):
            if sg*x<.19 or i in chart:continue
            if i in socket:
                new[i]=points[socket.index(i)]
                continue
            distances=np.linalg.norm(old-coords[i],axis=1)
            closest=distances.min()
            if closest<.33:
                field=np.exp(-((distances-closest)/.072)**2)
                new[i]+=np.average(correction,axis=0,weights=field)*(1-smooth(0,.33,closest))
        # v is the painted sleeve progression. Keep its station IDs stable for
        # editing, using the whole upper arm to carry the slope out from the neck.
        for t in LEVELS:
            longitudinal=.041+.959*t
            for k,i in enumerate(rows[t]):
                p=arm_section(longitudinal,chart[i][0],remi)
                p[0]*=sg
                new[i]=p
                hand=smooth(.48,.65,t)
                elbow=smooth(.08,.70,t)
                w={'upper_arm.'+name:(1-elbow)**2*(1-hand),
                   'elbow_roll.'+name:2*elbow*(1-elbow)*(1-hand),
                   'forearm.'+name:elbow**2*(1-hand),'paw.'+name:hand}
                if t<.36:
                    root=dock[rows[0][k]]
                    spine=smooth(.78,1.18,new[root,2])
                    host={'spine':spine,'pelvis':1-spine}
                    blend={0:.15,.08:.42,.17:.70,.27:.92}[t]
                    clav=.38*(1-t/.36)
                    clav=min(clav,w['upper_arm.'+name])
                    w['upper_arm.'+name]-=clav
                    w['clavicle.'+name]=clav
                    w={g:blend*val for g,val in w.items()}
                    for g,val in host.items():w[g]=w.get(g,0)+(1-blend)*val
                assign(coat,i,w)
        cap=next(i for i,(_,t) in chart.items() if t>.99 and coords[i,0]*sg>0)
        tip=arm_spine(1,remi);tip[0]*=sg;new[cap]=tip
        def joint(t):
            p=arm_spine(t,remi);p[0]*=sg;return Vector(p)
        sh,el,wr=joint(.014),joint(.457),joint(.723)
        joints.update({'clavicle.'+name:(rig.data.bones['clavicle.'+name].head_local.copy(),sh),
                       'upper_arm.'+name:(sh,el),'forearm.'+name:(el,wr),
                       'elbow_roll.'+name:(el,el.lerp(wr,.40)), 'paw.'+name:(wr,joint(1))})
        # Fit a shallow side seat at rest. The flank stays full on either side
        # in depth; the arm can read as part of the torso in the front projection.
        ztable=np.linspace(0,1,101)
        centers=np.array([arm_spine(t,remi) for t in ztable])
        for i,(x,y,z) in enumerate(new):
            if i in chart or i in socket or sg*x<.39 or not .40<z<1.10:continue
            t=np.interp(z,centers[::-1,2],ztable[::-1]);c=arm_spine(t,remi)
            rx=np.interp(t,[0,.5,.7,.84,.94,1],[.15,.145,.14,.151,.124,.05])
            dy=(y-c[1])/(1.19*rx)
            if abs(dy)>=1.42:continue
            limit=c[0]-.91*rx*math.sqrt(max(0.,1.-min(abs(dy),.97)**2))-.036
            weight=(1-smooth(1.0,1.42,abs(dy)))*smooth(.40,.50,z)*(1-smooth(1.01,1.10,z))
            new[i,0]-=sg*max(0.,abs(x)-limit)*weight
    for v in mesh.vertices:
        if v.index in chart:continue
        x,y,z=new[v.index]
        if abs(x)>.27 and .81<z<1.30 and all(coat.vertex_groups[g.group].name in ('spine','pelvis') for g in v.groups):
            spine=smooth(.78,1.18,z)
            assign(coat,v.index,{'spine':spine,'pelvis':1-spine})
    mesh.vertices.foreach_set('co',new.astype(np.float32).ravel())
    mesh.update()
    return joints

def coat_bones(coat,rig):
    """A calf volume per leg lets the knee read through fur without moving the belly."""
    for side in ('L','R'):
        root=coat.vertex_groups['haunch.'+side]
        calf=coat.vertex_groups.new(name='calf_coat.'+side)
        for v in coat.data.vertices:
            z=v.co.z
            if not .16<z<.46:continue
            w=next((g.weight for g in v.groups if g.group==root.index),0.)
            share=.67*smooth(.16,.23,z)*(1-smooth(.27,.46,z))
            if w*share<.002:continue
            groups={coat.vertex_groups[g.group].name:g.weight for g in v.groups}
            groups[root.name]=w*(1-share);groups[calf.name]=w*share
            assign(coat,v.index,groups)

def soften_haunch(coat):
    """Fair the belly-to-thigh junction where the two leg lofts meet.

    A sharp maximum in the old haunch weights produced a horizontal hem
    when the trailing foot came forward. Refine that surface and diffuse
    the skin weights over connected faces, retaining the planted-foot bed.
    """
    import bmesh
    mesh=coat.data
    group_names=[g.name for g in coat.vertex_groups]
    def is_leg(vertex):
        return not any(group_names[g.group].startswith(('clavicle','upper_arm','forearm','elbow_roll','paw')) and g.weight>.0001 for g in vertex.groups)
    allowed={v.index for v in mesh.vertices if .158<v.co.z<.795 and abs(v.co.x)>.14 and is_leg(v)}
    bm=bmesh.new();bm.from_mesh(mesh);bm.verts.ensure_lookup_table();bm.verts.index_update()
    edges=[e for e in bm.edges if all(v.index in allowed for v in e.verts)]
    bmesh.ops.subdivide_edges(bm,edges=edges,cuts=1,use_grid_fill=True)
    bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>4])
    bm.to_mesh(mesh);bm.free();mesh.update()
    pts=np.array([v.co[:]for v in mesh.vertices]);n=len(pts)
    adjacency=[set() for _ in range(n)]
    for e in mesh.edges:
        a,b=e.vertices;adjacency[a].add(b);adjacency[b].add(a)
    editable={v.index:smooth(.14,.29,abs(v.co.x))*smooth(.163,.26,v.co.z)*(1-smooth(.62,.795,v.co.z))
              for v in mesh.vertices if .163<v.co.z<.795 and is_leg(v)}
    groups=sorted({g.group for i in editable for g in mesh.vertices[i].groups})
    column={g:j for j,g in enumerate(groups)}
    weights=np.zeros((n,len(groups)))
    for v in mesh.vertices:
        for g in v.groups:
            if g.group in column:weights[v.index,column[g.group]]=g.weight
    original=pts.copy()
    for iteration in range(14):
        next_weights=weights.copy();next_pts=pts.copy()
        for i,falloff in editable.items():
            if not adjacency[i]:continue
            ids=list(adjacency[i])
            # Inverse rest-edge length avoids bias toward long torso quads.
            influence=1/np.maximum(.012,np.linalg.norm(original[ids]-original[i],axis=1))
            influence/=sum(influence)
            next_weights[i]+=.68*falloff*(influence@weights[ids]-weights[i])
            if iteration<7:next_pts[i]+=.48*falloff*(influence@pts[ids]-pts[i])
        weights=next_weights;pts=next_pts
    for i in editable:
        assign(coat,i,{group_names[g]:weights[i,j] for j,g in enumerate(groups) if weights[i,j]>1e-7})
    mesh.vertices.foreach_set('co',pts.astype(np.float32).ravel());mesh.update()

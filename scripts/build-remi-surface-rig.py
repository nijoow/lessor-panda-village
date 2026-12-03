"""Blender: rebuild Remi's shoulder binding and author a compact FK arm swing.

Open a fresh remi-review.blend from build-remi-review.py, then run this script
with `-- NEW_OUTPUT_DIRECTORY`. Bind positions, topology and the other joints
stay unchanged. The two skin boundaries are measured along the welded mesh.
"""
import hashlib
import heapq
import importlib.util
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Quaternion, Vector

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('remi_raster', Path(__file__).with_name('refine-character-limbs-rings.py'))
tools = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tools)
sm = tools.sm


def distances(graph, mask):
    result = np.full(len(graph), np.inf)
    heap = [(0., int(i)) for i in np.flatnonzero(mask)]
    result[mask] = 0
    while heap:
        val, i = heapq.heappop(heap)
        if val != result[i]: continue
        for j, length in graph[i]:
            test = val + length
            if test < result[j]:
                result[j] = test
                heapq.heappush(heap, (test, j))
    return result


def rebind(body):
    mesh = body.data
    groups, ids, neighbors = tools.helpers.connected_surface(mesh)
    points = np.array([mesh.vertices[g[0]].co[:] for g in groups]); x,y,z = points.T
    ax = np.abs(x)
    graph = [[(j, float(np.linalg.norm(points[i]-points[j]))) for j in row] for i,row in enumerate(neighbors)]
    old = tools.weights_of(body)
    tail = np.array([sum(w for n,w in old[g[0]].items() if n.startswith('tail.')) for g in groups])
    # The paw and the cheek overhang the same screen pixels. Seed actual pieces
    # of their surfaces; proximity through empty space must never spread weights.
    rigid_body = (ax < .42) | (z < .56) | (z > 1.28) | (tail > .90) | (y > .20)
    rigid_body |= (ax < .60) & (z < .79) & (y > -.15)
    rigid_body |= (ax < .60) & (y < -.45) & (z < 1.07)
    digit = (ax > .71) & (z > .615) & (z < 1.08) & (y < -.32) & (tail < .05)
    digit |= (ax > .86) & (z < 1.04) & (z > .62) & (y < -.18) & (tail < .05)
    dp, db = distances(graph, digit), distances(graph, rigid_body)
    u = np.divide(db, db+dp, out=np.zeros_like(db), where=np.isfinite(db+dp)&(db+dp>0))
    # Relax on mesh edges, with the palm and torso as fixed boundary conditions.
    # Using physical edge lengths avoids sharp transitions across tiny triangles.
    rows = np.array([i for i, row in enumerate(graph) for _ in row]); cols = np.array([j for row in graph for j,_ in row]); g = 1/np.array([max(.005,d) for row in graph for _,d in row]); den=np.maximum(np.bincount(rows,g,minlength=len(u)),1e-9)
    fixed = rigid_body | digit
    for _ in range(100):
        relaxed = .25*u + .75*np.bincount(rows,g*u[cols],minlength=len(u))/den
        u[~fixed] = relaxed[~fixed]
    changed = 0
    for i,group in enumerate(groups):
        for idx in group:
            w = old[idx]; names = ('arm.', 'forearm.', 'hand.'); prev = sum(a for n,a in w.items() if n.startswith(names))
            if prev < 1e-7 and (rigid_body[i] or u[i]<.00001): continue
            if z[i]>1.34 or z[i]<.51 or tail[i]>.95: continue
            suffix = 'L' if x[i]<0 else 'R'
            member = float(sm(.00,.93,u[i])) * (1-tail[i]); fore = float(sm(.18,.76,u[i])); hand = float(sm(.42,.93,u[i]))
            background = {n:a for n,a in w.items() if not n.startswith(names) and not n.startswith('tail.')}
            total = sum(background.values()); remain = max(0,1-tail[i]-member)
            if total < .00001:
                s = float(sm(.64,1.12,z[i])); background = {'hips':1-s,'spine':s};total=1
            new = {n:a*remain/total for n,a in background.items()}
            new.update({n:a for n,a in w.items() if n.startswith('tail.')})
            new.update({'arm.'+suffix:member*(1-fore), 'forearm.'+suffix:member*fore*(1-hand), 'hand.'+suffix:member*fore*hand})
            top = sorted(((n,a) for n,a in new.items() if a>1e-7),key=lambda pair:-pair[1])[:4]; norm = sum(a for n,a in top);new = {n:a/norm for n,a in top}
            if all(abs(w.get(n,0)-new.get(n,0)) < 1e-6 for n in w.keys()|new.keys()): continue
            for n in w: body.vertex_groups[n].remove([idx])
            for n,a in new.items(): body.vertex_groups[n].add([idx],a,'REPLACE')
            changed += 1
    field, coverage, ring_report = tools.surface_field(body, groups, ids, neighbors, old)
    return {'changedWeights':changed, 'palmPins':int(digit.sum()), 'bodyPins':int(rigid_body.sum()), 'tailSurface':ring_report}, coverage, field


def author_arms(rig):
    # Remi inherits a Repa two-bone IK and Copy Rotation pair on each arm.
    # Capture the evaluated seated/secondary poses before retiring these four
    # solvers; otherwise the inherited goals overwrite FK in Blender AND GLB.
    scene=bpy.context.scene; rest=rig.data.bones; pose=rig.pose.bones
    names=[f'{joint}.{side}' for side in ('L','R') for joint in ('arm','forearm','hand')]
    actions=list(bpy.data.actions); cached={}; constraints={}
    for action in actions:
        rig.animation_data.action=action; start,end=map(int,action.frame_range); frames=[]
        for f in range(start,end+1):
            scene.frame_set(f);phase=(f-start)/(end-start)
            foot_delta=pose['foot.R'].matrix.translation.y-pose['foot.L'].matrix.translation.y
            keep=action.name in ('RemiJump','RemiDance','RemiSit','RemiSitDown','RemiStandUp')
            previous={n:rig.convert_space(pose_bone=pose[n],matrix=pose[n].matrix,from_space='POSE',to_space='LOCAL').decompose() for n in names} if keep else {}
            frames.append((f,phase,foot_delta,previous))
        cached[action.name]=frames
    for n in names:
        constraints[n]=[c.type for c in pose[n].constraints]
        for c in list(pose[n].constraints): pose[n].constraints.remove(c)
    def turn(axis,angle): return Quaternion(Vector(axis),math.radians(angle))
    zero=Vector((0,0,0)); unit=Vector((1,1,1)); ident=Quaternion((1,0,0,0))
    for action in actions:
        name=action.name;rig.animation_data.action=action;last={}
        for f,t,delta,previous in cached[name]:
            mix=(1-float(sm(.04,.40,t)) if name=='RemiSitDown' else float(sm(.60,.96,t)) if name=='RemiStandUp' else 0 if name in ('RemiDance','RemiSit','RemiJump') else 1)
            for side,sgn in [('L',-1),('R',1)]:
                # A foot moving back (+Y) is paired with the arm moving forward.
                moving=name in ('RemiWalk','RemiRun');swing=-sgn*delta*(58 if name=='RemiRun' else 37) if moving else 0
                swing=max(-32,min(32,swing));wave=float(sm(.00,.25,t)*(1-sm(.74,1,t))) if name=='RemiWave' and side=='R' else 0
                axis=(sgn*.79,-.24,-.57); twist=-sgn*(25-24*wave); adduct=sgn*(11-64*wave)
                shoulder=turn((1,0,0),swing) @ turn((0,1,0),adduct) @ turn(axis,twist)
                elbow=turn((1,0,0),-3-(max(0,-swing)*.23) - wave*9) @ turn((0,1,0),-sgn*wave*15)
                wrist=turn((0,1,0),sgn*wave*11*math.sin(math.tau*3*t)) @ turn(axis,-sgn*(10-8*wave))
                for joint,offset in zip(('arm','forearm','hand'),(shoulder,elbow,wrist)):
                    n=joint+'.'+side; bind=rest[n].matrix_local.to_quaternion();q=bind.inverted() @ offset @ bind
                    loc,old,scale=previous.get(n,(zero,ident,unit));q.make_compatible(old);q=old.slerp(q,mix) if mix<1 else q
                    if n in last:q.make_compatible(last[n]);
                    last[n]=q.copy();pb=pose[n];pb.rotation_quaternion=q;pb.location=loc.lerp(zero,mix);pb.scale=scale.lerp(unit,mix)
                    for path in ('location','rotation_quaternion','scale'):pb.keyframe_insert(path,frame=f,group=n)
    return constraints


def raster_priority(mesh,w,h,margin=3):
 uv=mesh.uv_layers.active.data;mesh.calc_loop_triangles()
 for tri in mesh.loop_triangles:
  indices=list(tri.vertices);co=np.array([uv[i].uv[:]for i in tri.loops])*[w,h]-.5
  lo=np.maximum(np.floor(co.min(0)).astype(int)-margin,0);hi=np.minimum(np.ceil(co.max(0)).astype(int)+margin,[w-1,h-1])
  if np.any(hi<lo):continue
  e1,e2=co[1]-co[0],co[2]-co[0];det=e1[0]*e2[1]-e2[0]*e1[1]
  if abs(det)<1e-9:continue
  xx,yy=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1));dx,dy=xx-co[0,0],yy-co[0,1]
  a=(dx*e2[1]-dy*e2[0])/det;b=(e1[0]*dy-e1[1]*dx)/det;c=1-a-b
  inside=(a>=-margin*np.linalg.norm(e2)/abs(det))&(b>=-margin*np.linalg.norm(e1)/abs(det))&(c>=-margin*np.linalg.norm(co[2]-co[1])/abs(det))
  priority=inside.astype(np.uint8)+((a>=0)&(b>=0)&(c>=0)).astype(np.uint8)
  a=np.maximum(a,0);b=np.maximum(b,0);c=np.maximum(c,0);norm=a+b+c
  yield indices,np.s_[lo[1]:hi[1]+1,lo[0]:hi[0]+1],(c/norm,a/norm,b/norm),priority


def paint(body,tail,field,out):
    mesh=body.data; node=mesh.materials[0].node_tree.nodes.get('Principled BSDF').inputs['Base Color'].links[0].from_node
    old=node.image;w,h=old.size;orig=np.empty(w*h*4,np.float32);old.pixels.foreach_get(orig);orig=orig.reshape(h,w,4);img=orig.copy()
    # UV gutters only fill empty texels, never pixels belonging to a neighbour.
    priority=np.zeros((h,w),np.uint8);xyz=np.array([v.co[:]for v in mesh.vertices]);orange=np.array([.953,.493,.180]);brown=np.array([.365,.182,.100]);foot=np.array([.31,.15,.085]);
    weights=tools.weights_of(body);arms=np.array([sum(v for n,v in d.items() if n.startswith(('arm.','forearm.','hand.'))) for d in weights]);protected=np.zeros((h,w),bool)
    for ids,sl,bary,order in raster_priority(mesh,w,h,margin=3):
        pts=xyz[ids];pos=sum(p*k[:,:,None] for p,k in zip(pts,bary));x,y,z=pos.transpose(2,0,1)
        t=sm(.12,.91,sum(tail[i]*k for i,k in zip(ids,bary)))
        # Two bands across oblique cross sections of the curved tail, continuous
        # around its hidden side. No UV island or hand position sets a ring edge.
        u=sum(field[i]*k for i,k in zip(ids,bary));band=sm(.165,.198,u)*(1-sm(.365,.4,u))+sm(.575,.61,u)*(1-sm(.797,.832,u))
        col=orig[sl][:,:,:3].copy();rings=orange+(brown-orange)*band[:,:,None];col+=(rings-col)*t[:,:,None]
        footmask=(1-sm(.29,.37,z))*sm(.08,.13,z)*(1-t)*sm(.075,.15,np.abs(x))*(1-sm(.63,.71,np.abs(x)))*(1-sm(.12,.28,y))
        # A curved instep keeps the sole/toe dark and avoids a straight shoe rim.
        bound=.245-.043*np.clip((y+.23)/.24,-1,1)-.021*np.clip(np.abs(np.abs(x)-.34)/.25,0,1);k=sm(bound-.023,bound+.023,z)
        col+=(foot+(orange-foot)*k[:,:,None]-col)*footmask[:,:,None]
        arm=sum(arms[i]*k for i,k in zip(ids,bary));span=(np.abs(x)-.49)*.71-(y+.14)*.20-(z-1.16)*.64
        cuff=sm(.295,.38,span);r,g,bl=orig[sl][:,:,0],orig[sl][:,:,1],orig[sl][:,:,2];pad=sm(.65,.83,r)*sm(.23,.34,bl)*sm(1.15,1.35,r/np.maximum(g,.01))
        cover=sm(.025,.69,arm)*(1-t)*(1-pad);col+=((orange+(foot-orange)*cuff[:,:,None])-col)*cover[:,:,None]
        if all(weights[i].get('head',0)>.93 for i in ids) or max(pts[:,2])<.08: protected[sl]|=order>0
        # Identify interior texels from the original UV triangle, before gutter
        # clamp. Even an unpainted face claims its own texels with higher priority.
        use=(order>0)&(order>=priority[sl]);img[sl][:,:,:3][use]=col[use];priority[sl][use]=order[use]
    # UV islands of mixed neck/shoulder faces can touch protected face corners.
    # Reserve the sampled texel and its bilinear footprint at every protected
    # loop, even when its two triangle neighbours legitimately follow the arm.
    layer=mesh.uv_layers.active.data
    for loop in mesh.loops:
        i=loop.vertex_index
        if weights[i].get('head',0)<=.93 and xyz[i,2]>=.08: continue
        uv=layer[loop.index].uv; px=int(np.floor(uv.x*w));py=int(np.floor(uv.y*h))
        protected[max(0,py-1):min(h,py+2),max(0,px-1):min(w,px+2)]=True
    img[protected]=orig[protected]
    im=bpy.data.images.new('Remi restart colour',w,h,alpha=True);im.colorspace_settings.name=old.colorspace_settings.name;im.pixels.foreach_set(img.ravel());im.file_format='PNG';im.filepath_raw=str(out/'remi-basecolor.png');im.save();packed=bpy.data.images.load(im.filepath_raw,check_existing=False);packed.pack();node.image=packed


def main():
    out=Path(sys.argv[sys.argv.index('--')+1]).resolve();out.mkdir(exist_ok=False,parents=True)
    body=bpy.data.objects['RemiBody'];rig=bpy.data.objects['RemiSkeleton'];mesh=body.data
    def geo():
        a=np.empty(3*len(mesh.vertices),np.float32);mesh.vertices.foreach_get('co',a);return hashlib.sha256(a.tobytes()).hexdigest()
    before=geo();report,tail,field=rebind(body);report['retiredArmConstraints']=author_arms(rig);paint(body,tail,field,out);assert geo()==before
    rig.animation_data.action=bpy.data.actions['RemiIdle'];bpy.context.scene.frame_set(0)
    bpy.ops.object.select_all(action='DESELECT');body.select_set(True);rig.select_set(True);bpy.context.view_layer.objects.active=rig
    source=Path(bpy.data.filepath);report.update({'inputBlendSHA256':hashlib.sha256(source.read_bytes()).hexdigest(),'bindPositionHash':before,'changedBindPositions':0})
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'remi.blend'));bpy.ops.export_scene.gltf(filepath=str(out/'remi.glb'),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='ACTIONS',export_anim_single_armature=True,export_force_sampling=True,export_frame_range=False,export_def_bones=True,export_extras=True)
    report['glbSHA256']=hashlib.sha256((out/'remi.glb').read_bytes()).hexdigest();(out/'manifest.json').write_text(json.dumps(report,indent=2))

if __name__=='__main__':main()

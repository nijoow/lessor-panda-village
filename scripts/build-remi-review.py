"""Build a local Remi review derivative; preserve the source and the active Repa.

Blender -b --python-exit-code 1 --python scripts/build-remi-review.py --
  --source assets/player/source/remi-meshy-candidate-v2.glb
  --rig .local-review/20261116-joints/candidate-2/repa-natural.blend --output NEW_DIR

The MASTER guides local corrections; this is not a claim of final art approval.
"""
import argparse
import hashlib
import heapq
import json
import math
import struct
import sys
from pathlib import Path

import bpy
import bmesh
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree

SOURCE_SHA='f09dc1abebd5c9ff920a5e7374db10766a8c78fc6eef9b4e2d69576d24d6ed37'
RIG_SHA='da604e28cd8ae9fd90f240efee03fef3d17a020bf541ebcf48421bc2c4ad2ba8'
SCALE=2.7130698335531633/(.9156590104103088+.9164310097694397)
CENTER_X=-.2532310038805008
GROUND=.03689758


def sm(a,b,x):
    t=np.clip((x-a)/(b-a),0,1)
    return t*t*(3-2*t)


def normalize_reference(source,out):
    data=source.read_bytes();n=struct.unpack_from('<I',data,12)[0]
    j=json.loads(data[20:20+n]);raw=data[28+n:]
    j['nodes'][0]['matrix']=[SCALE,0,0,0,0,SCALE,0,0,0,0,SCALE,0,-CENTER_X*SCALE,.9164310097694397*SCALE+GROUND,-.04*SCALE,1]
    j['nodes'][0]['name']='RemiSource'
    js=json.dumps(j,separators=(',',':')).encode();js+=b' '*(-len(js)%4)
    (out/'remi-source.glb').write_bytes(struct.pack('<III',0x46546c67,2,28+len(js)+len(raw))+struct.pack('<II',len(js),0x4e4f534a)+js+struct.pack('<II',len(raw),0x004e4942)+raw)


def paint(body,out):
    mesh=body.data;mat=mesh.materials[0];bs=mat.node_tree.nodes.get('Principled BSDF')
    node=bs.inputs['Base Color'].links[0].from_node;old=node.image;w,h=old.size
    rgba=np.empty(w*h*4,np.float32);old.pixels.foreach_get(rgba);rgba=rgba.reshape(h,w,4)
    original=rgba.copy();r,g,b=[rgba[:,:,i].copy()for i in range(3)]
    orange=sm(.60,.8,r)*sm(.22,.4,g)*sm(1.3,1.65,r/np.maximum(g,.01))*sm(1.25,1.8,g/np.maximum(b,.01))
    copper=np.array([245,125,41],np.float32)/255
    detail=np.clip(.96+.06*r,.96,1.02)
    rgba[:,:,:3]=rgba[:,:,:3]*(1-orange[:,:,None])+copper*detail[:,:,None]*orange[:,:,None]
    mesh.calc_loop_triangles();uv=mesh.uv_layers.active.data
    coverage=np.zeros((h,w),bool);palm_texels=0
    for tri in mesh.loop_triangles:
        pts=np.array([mesh.vertices[i].co[:]for i in tri.vertices])
        normal=np.cross(pts[1]-pts[0],pts[2]-pts[0]);normal/=max(float(np.linalg.norm(normal)),1e-12)
        palm_facing=float(sm(.10,.55,-normal[1]))
        sole_facing=float(sm(.10,.55,-normal[2]))
        # Palm/sole work is deliberately excluded from head, blush and ribbon.
        if pts[:,2].min()>1.15 or np.abs(pts[:,0]).max()<.20:
            continue
        co=np.array([uv[i].uv[:]for i in tri.loops])*[w,h]-.5
        lo=np.maximum(np.floor(co.min(0)).astype(int),0);hi=np.minimum(np.ceil(co.max(0)).astype(int),[w-1,h-1])
        if np.any(hi<lo):continue
        xx,yy=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1))
        e1,e2=co[1]-co[0],co[2]-co[0];det=e1[0]*e2[1]-e2[0]*e1[1]
        if abs(det)<1e-9:continue
        dx,dy=xx-co[0,0],yy-co[0,1]
        a=(dx*e2[1]-dy*e2[0])/det;b=(e1[0]*dy-e1[1]*dx)/det;c=1-a-b
        inside=(a>=-1e-5)&(b>=-1e-5)&(c>=-1e-5)
        p=c[:,:,None]*pts[0]+a[:,:,None]*pts[1]+b[:,:,None]*pts[2]
        x,y,z=p[:,:,0],p[:,:,1],p[:,:,2]
        palm=sm(.60,.70,np.abs(x))*(1-sm(1.12,1.20,np.abs(x)))*sm(.50,.58,z)*(1-sm(1.04,1.17,z))*(1-sm(-.18,-.08,y))
        sole=(1-sm(.055,.11,z))*sm(.20,.27,np.abs(x))*(1-sm(.63,.70,np.abs(x)))
        region=np.maximum(palm,sole)*inside
        if region.max()<.001:continue
        px=np.abs(x)-.87;pz=z-.83
        hand_shapes=[1-sm(.93,1.05,np.sqrt((px/.066)**2+((pz+.035)/.065)**2))]
        for a0,b0 in [(-.075,.065),(0,.105),(.075,.065)]:
            hand_shapes.append(1-sm(.92,1.05,np.sqrt(((px-a0)/.030)**2+((pz-b0)/.031)**2)))
        fx=np.abs(x)-.38;fy=y+.22
        foot_shapes=[1-sm(.92,1.05,np.sqrt((fx/.083)**2+(fy/.09)**2))]
        for a0,b0 in [(-.08,-.13),(0,-.16),(.08,-.13)]:
            foot_shapes.append(1-sm(.92,1.05,np.sqrt(((fx-a0)/.033)**2+((fy-b0)/.033)**2)))
        pads=np.maximum(np.maximum.reduce(hand_shapes)*palm*palm_facing,np.maximum.reduce(foot_shapes)*sole*sole_facing)
        cocoa=np.array([.30,.135,.065]);pink=np.array([1.,.64,.43])
        color=cocoa*(1-pads[:,:,None])+pink*pads[:,:,None]
        sl=np.s_[lo[1]:hi[1]+1,lo[0]:hi[0]+1]
        rgba[sl][:,:,:3]=rgba[sl][:,:,:3]*(1-region[:,:,None])+color*region[:,:,None]
        coverage[sl]|=inside&(region>.05);palm_texels+=int((region>.05).sum())
    image=bpy.data.images.new('RemiReviewBaseColor',w,h,alpha=True)
    image.colorspace_settings.name=old.colorspace_settings.name;image.pixels.foreach_set(rgba.ravel())
    image.filepath_raw=str(out/'basecolor.png');image.file_format='PNG';image.save()
    loaded=bpy.data.images.load(str(out/'basecolor.png'),check_existing=False);loaded.pack();node.image=loaded
    for key in ('Metallic','Roughness'):
        for link in list(bs.inputs[key].links):mat.node_tree.links.remove(link)
    bs.inputs['Metallic'].default_value=0;bs.inputs['Roughness'].default_value=.86;bs.inputs['Specular IOR Level'].default_value=.24
    for n in mat.node_tree.nodes:
        if n.type=='NORMAL_MAP':n.inputs['Strength'].default_value=.25
    return {'paintedPalmSoleSamples':palm_texels,'orangePixels':int((orange>.5).sum()),'textureSize':[w,h]}


def build(source,template,out):
    if hashlib.sha256(source.read_bytes()).hexdigest()!=SOURCE_SHA:raise ValueError('Unexpected Remi source')
    if hashlib.sha256(template.read_bytes()).hexdigest()!=RIG_SHA:raise ValueError('Unexpected Repa rig template')
    out.mkdir(parents=True,exist_ok=False)
    normalize_reference(source,out)
    bpy.ops.wm.open_mainfile(filepath=str(template))
    rig=bpy.data.objects['RepaQualitySkeleton'];rig.name='RemiSkeleton';rig.animation_data.action=None
    for p in rig.pose.bones:p.matrix_basis.identity()
    for o in list(bpy.context.scene.objects):
        if o!=rig:bpy.data.objects.remove(o,do_unlink=True)
    bpy.ops.import_scene.gltf(filepath=str(source))
    body=next(o for o in bpy.context.scene.objects if o.type=='MESH');body.name='RemiBody'
    mesh=body.data;before_tris=sum(len(p.vertices)-2 for p in mesh.polygons)
    for v in mesh.vertices:
        p=body.matrix_world@v.co
        v.co=Vector(((p.x-CENTER_X)*SCALE,(p.y+.04)*SCALE,(p.z+.9164310097694397)*SCALE+GROUND))
    body.matrix_world.identity()
    bpy.ops.object.select_all(action='DESELECT');body.select_set(True);bpy.context.view_layer.objects.active=body
    # glTF splits vertices at UV/normal seams. Weld the geometric surface before
    # decimation; loop UVs stay independent, but a seam can no longer collapse
    # in two different directions and open when the rig moves.
    bm=bmesh.new();bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.00001)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(mesh);bm.free();mesh.update()
    modifier=body.modifiers.new('Review triangle budget','DECIMATE');modifier.ratio=48000/before_tris
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    mesh=body.data;print('Reduced',before_tris,'to',sum(len(p.vertices)-2 for p in mesh.polygons),'triangles',flush=True)
    # Bound the thick rear ear profile while leaving the front ribbon/face alone.
    for v in mesh.vertices:
        p=v.co
        amount=float(sm(2.15,2.33,p.z)*sm(.51,.66,abs(p.x))*sm(-.20,-.06,p.y))
        p.z-=.08*(p.z-2.1)*amount
        p.y-=.12*(p.y+.04)*amount
        # Remove the relief of the extra source palm pads before repainting 3+1.
        palm=float(sm(.65,.78,abs(p.x))*(1-sm(1.04,1.15,abs(p.x)))*sm(.60,.71,p.z)*(1-sm(1.01,1.12,p.z))*(1-sm(-.36,-.24,p.y)))
        rad=max(0,1-((abs(p.x)-.87)/.23)**2-((p.z-.83)/.22)**2)
        target=-.37-.09*math.sqrt(rad)
        p.y=p.y*(1-.75*palm)+target*.75*palm
    # Welded position smoothing does not open the UV seams of the imported mesh.
    lookup,groups,ids={},[],[]
    for i,v in enumerate(mesh.vertices):
        key=tuple(round(x,5)for x in v.co)
        if key not in lookup:lookup[key]=len(groups);groups.append([])
        ids.append(lookup[key]);groups[ids[-1]].append(i)
    neighbors=[set()for _ in groups]
    for e in mesh.edges:
        a,b=[ids[i]for i in e.vertices]
        if a!=b:neighbors[a].add(b);neighbors[b].add(a)
    points=[sum((mesh.vertices[i].co for i in g),Vector())/len(g)for g in groups]
    for _ in range(5):
        for rate in (.38,-.36):
            updated=[p.copy()for p in points]
            for g,p in enumerate(points):
                amount=float((1-sm(1.12,1.32,p.z))*sm(.12,.35,p.z))
                if amount>.01 and neighbors[g]:updated[g]=p.lerp(sum((points[n]for n in neighbors[g]),Vector())/len(neighbors[g]),rate*amount)
            points=updated
    for g,indexes in enumerate(groups):
        for i in indexes:mesh.vertices[i].co=points[g]
    # Match both rest soles to the template's foot contact offset.
    for sign in (-1,1):
        sole=[v for v in mesh.vertices if sign*v.co.x>.12 and v.co.z<.15 and v.co.y<.20]
        shift=GROUND-min(v.co.z for v in sole)
        for v in mesh.vertices:
            if sign*v.co.x>.10 and v.co.y<.20:v.co.z+=shift*(1-float(sm(.12,.40,v.co.z)))
    material_report=paint(body,out)
    deform=[b for b in rig.data.bones if b.use_deform]
    for b in deform:body.vertex_groups.new(name=b.name)
    segments=[(rig.data.bones['tail.%02d'%i].head_local.copy(),rig.data.bones['tail.%02d'%i].tail_local.copy())for i in range(1,4)]
    # The tail's front surface is spatially close to the right hand. Distance
    # along the connected surface separates those two protrusions reliably.
    surface_points=[mesh.vertices[g[0]].co.copy()for g in groups]
    tree=KDTree(len(surface_points))
    for i,p in enumerate(surface_points):tree.insert(p,i)
    tree.balance()
    graph=[[(j,(surface_points[i]-surface_points[j]).length)for j in ns]for i,ns in enumerate(neighbors)]
    def distances(seeds):
        result=[math.inf]*len(groups);queue=[]
        for seed in seeds:
            _,i,_=tree.find(Vector(seed));result[i]=0;heapq.heappush(queue,(0,i))
        while queue:
            distance,i=heapq.heappop(queue)
            if distance!=result[i]:continue
            for j,length in graph[i]:
                new=distance+length
                if new<result[j]:result[j]=new;heapq.heappush(queue,(new,j))
        return result
    tail_distance=distances([(1.60,.35,1.0),(1.25,-.03,.95),(1.1,.7,.65),(.85,.35,.40)])
    other_distance=distances([(.87,-.40,.84),(.90,-.16,.85),(0,-.43,.80),(0,.35,.75),(0,-.45,1.8),(0,.30,1.8)])
    for v in mesh.vertices:
        x,y,z=v.co;side='L'if x<0 else'R';w={}
        g=ids[v.index]
        tail=float(sm(.18,.40,x)*sm(-.10,.18,other_distance[g]-tail_distance[g])*(1-sm(1.55,1.70,z)))
        # Front paws are contact surfaces, even where their rear edge is close
        # to the tail base. They must retain the template's planted foot motion.
        tail*=1-float((1-sm(.20,.40,y))*(1-sm(.30,.50,z)))
        if tail>.001:
            distances=[]
            for a,b in segments:
                ab=b-a;t=max(0,min(1,(v.co-a).dot(ab)/ab.length_squared));distances.append(max(.04,(v.co-a-ab*t).length))
            influences=[1/d**4 for d in distances];total=sum(influences)
            for i,weight in enumerate(influences):w['tail.%02d'%(i+1)]=tail*weight/total
        remaining=1-tail
        head=float(sm(1.13,1.31,z))
        if y<-.35 and z>1.18:head=1
        w['head']=remaining*head;remaining*=1-head
        arm=float(sm(.47,.68,abs(x))*sm(.58,.72,z)*(1-sm(1.23,1.34,z))*(1-sm(.10,.30,y)))
        fore=float(sm(.58,.80,abs(x)));hand=float(sm(.77,.94,abs(x)))
        # Keep the broad Remi palm rigid. A cross-palm elbow blend creates a
        # long pointed mitten when the wrist turns upward during the wave.
        palm=float(sm(.58,.67,abs(x))*sm(.40,.50,z)*(1-sm(1.04,1.16,z))*(1-sm(-.08,.08,y)))
        palm*=1-float(sm(.05,.15,tail))
        arm=max(arm,palm);fore=max(fore,palm);hand=max(hand,palm)
        w['arm.'+side]=remaining*arm*(1-fore)
        w['forearm.'+side]=remaining*arm*fore*(1-hand)
        w['hand.'+side]=remaining*arm*fore*hand
        remaining*=1-arm
        leg=float((1-sm(.45,.68,z))*sm(.07,.24,abs(x))*(1-sm(.16,.33,y)))
        # Remi has wider paws than Repa: their inner edges approach the centre
        # line. They must follow their ankle, not remain attached to the pelvis.
        if y<.20:leg=max(leg,float(1-sm(.18,.36,z)))
        foot=float(1-sm(.18,.30,z));shin=float(1-sm(.30,.48,z))
        if z<.14 and y<.20:leg=1;foot=1
        w['leg.'+side]=remaining*leg*(1-shin)
        w['shin.'+side]=remaining*leg*shin*(1-foot)
        w['foot.'+side]=remaining*leg*shin*foot
        remaining*=1-leg;spine=float(sm(.64,1.12,z))
        w['spine']=remaining*spine;w['hips']=remaining*(1-spine)
        top=sorted(w.items(),key=lambda p:-p[1])[:4];total=sum(w for _,w in top)
        for name,weight in top:
            if weight>1e-7:body.vertex_groups[name].add([v.index],weight/total,'REPLACE')
    body.parent=rig;skin=body.modifiers.new('Remi native skin','ARMATURE');skin.object=rig
    mesh.update();mesh.calc_loop_triangles();normals=[Vector()for _ in groups]
    for tri in mesh.loop_triangles:
        a,b,c=[mesh.vertices[i].co for i in tri.vertices];n=(b-a).cross(c-a)
        for i in tri.vertices:normals[ids[i]]+=n
    for n in normals:n.normalize()
    for p in mesh.polygons:p.use_smooth=True
    mesh.normals_split_custom_set([normals[ids[l.vertex_index]]for l in mesh.loops])
    # Tail size differs from Repa. Determine a bounded clip-specific clearance,
    # then carry all tail joints together without changing the feet or body.
    tail_ids=[v.index for v in mesh.vertices if sum(g.weight for g in v.groups if body.vertex_groups[g.group].name.startswith('tail.'))>.65]
    foot_ids=[v.index for v in mesh.vertices if v.co.z<.08 and sum(g.weight for g in v.groups if body.vertex_groups[g.group].name.startswith('foot.'))>.8]
    tail_clearance={}
    standing_offsets={}
    for action in list(bpy.data.actions):
        if not action.name.startswith('Repa'):continue
        rig.animation_data.action=action;start,end=map(int,action.frame_range)
        minimum=100;lowest_foot=100
        for f in np.linspace(start,end,33):
            bpy.context.scene.frame_set(int(f),subframe=float(f-int(f)))
            o=body.evaluated_get(bpy.context.evaluated_depsgraph_get());m=o.to_mesh();minimum=min(minimum,min(m.vertices[i].co.z for i in tail_ids));lowest_foot=min(lowest_foot,min(m.vertices[i].co.z for i in foot_ids));o.to_mesh_clear()
        lift=max(0,.015-minimum);tail_clearance[action.name]=lift
        if lift>.30:raise ValueError('Remi tail requires an authored pose, not a large automatic lift')
        if lift>.0001:
            cached=[]
            for f in range(start,end+1):
                bpy.context.scene.frame_set(f);cached.append((f,{n:rig.pose.bones[n].matrix.copy()for n in ('tail.01','tail.02','tail.03')}))
            for f,matrices in cached:
                bpy.context.scene.frame_set(f)
                for name,matrix in matrices.items():
                    matrix.translation.z+=lift;rig.pose.bones[name].matrix=matrix;bpy.context.view_layer.update();rig.pose.bones[name].keyframe_insert('location',frame=f)
        if action.name=='RepaWave' and lowest_foot>.002:
            # Repa's older wave uses a different rest-ground offset. Match Remi's
            # planted idle without altering the waving arm or the source rig file.
            root=rig.pose.bones['root'];cached=[]
            for f in range(start,end+1):
                bpy.context.scene.frame_set(f);cached.append((f,root.location.copy()))
            delta=root.bone.matrix_local.to_quaternion().inverted()@Vector((0,0,.001-lowest_foot))
            for f,location in cached:
                root.location=location+delta;root.keyframe_insert('location',frame=f)
            standing_offsets[action.name]=.001-lowest_foot
        action.name=action.name.replace('Repa','Remi',1)
        print('Prepared',action.name,'tail clearance',round(lift,4),flush=True)
    rig.animation_data.action=bpy.data.actions['RemiIdle'];bpy.context.scene.frame_set(0)
    bpy.ops.object.select_all(action='DESELECT');body.select_set(True);rig.select_set(True);bpy.context.view_layer.objects.active=rig
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'remi-review.blend'))
    bpy.ops.export_scene.gltf(filepath=str(out/'remi-review.glb'),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='ACTIONS',export_anim_single_armature=True,export_force_sampling=True,export_frame_range=False,export_def_bones=True,export_extras=True)
    manifest={'sourceSHA256':SOURCE_SHA,'rigTemplateSHA256':RIG_SHA,'masterSHA256':'71ad8da56cc1f2b3c8d9dd4df519d3c22fd5534e23528707691f5f97cf8129a9','beforeTriangles':before_tris,'afterTriangles':sum(len(p.vertices)-2 for p in mesh.polygons),'vertices':len(mesh.vertices),'bones':len(deform),'clips':[a.name for a in bpy.data.actions],'tailClearance':tail_clearance,'normalization':{'scale':SCALE,'centerX':CENTER_X,'sourceGround':-.9164310097694397,'restSole':GROUND},'materials':material_report,'scope':'local candidate; source and Repa preserved; art and seated-fit approval pending','sha256':hashlib.sha256((out/'remi-review.glb').read_bytes()).hexdigest()}
    manifest['standingOffsets']=standing_offsets
    (out/'manifest.json').write_text(json.dumps(manifest,indent=2));print(json.dumps(manifest),flush=True)


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--source',type=Path,required=True);parser.add_argument('--rig',type=Path,required=True);parser.add_argument('--output',type=Path,required=True)
    a=parser.parse_args(sys.argv[sys.argv.index('--')+1:]);build(a.source.resolve(),a.rig.resolve(),a.output.resolve())

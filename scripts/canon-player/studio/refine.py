"""Apply the v5 art pass to an opened, hash-verified v4 .blend. Save As only.
Blender -b V4.blend -P refine.py -- PAINT_DIR NEW_NATIVE_DIR
"""
from pathlib import Path
import hashlib,json,math,sys
import bpy
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree

def ease(a,b,x):
    t=max(0.,min(1.,(x-a)/(b-a)))
    return t*t*(3-2*t)

def points(data):
    p=np.empty((len(data),3),np.float32)
    data.foreach_get('co',p.ravel())
    return p

def build(paint,out):
    scene=bpy.context.scene
    rig=next(o for o in scene.objects if o.type=='ARMATURE')
    who=rig['character'];rem=who=='Remi';src=Path(bpy.data.filepath)
    project=Path(__file__).resolve().parents[3]
    parent=project/'assets/player/source/canon-round-v4'
    meta=json.loads((parent/(who+'-detail.json')).read_text())
    assert hashlib.sha256(src.read_bytes()).hexdigest()==meta['nativeBlendSHA256'], 'Requires verified v4 source or its copy'
    out.mkdir(parents=True,exist_ok=True)
    assert not (out/(who+'.blend')).exists()
    parts={int(o.name[:2]):o for o in rig.children if o.type=='MESH' and o.name[:2].isdigit()}
    head,coat=parts[1],parts[5];mesh=head.data
    scales=(524 if rem else 516)/2.7
    center=269 if rem else 273;floor=619 if rem else 606
    def art(p):return center+p[0]*scales,floor-p[2]*scales
    def face_uv(p,side):
        x,y=art(p)
        # Continue forward markings around the bend; on the rear hemisphere
        # both sides reach the ginger gutter without duplicating the face.
        x+=side*min(490,900*max(0,p[1])**2)
        u=max(0.,min(1.,(x-54)/437));v=max(0.,min(1.,(y-83)/304))
        return ((8.5+u*1263)/2048,1-(8.5+v*747)/2048)
    keys=mesh.shape_keys.key_blocks;basis=points(keys[0].data).astype(float)
    offsets=np.zeros_like(basis)
    old_normals=[v.normal.copy() for v in mesh.vertices]
    for i,p in enumerate(basis):
        x,y=art(p);dx=x-(268.5 if rem else 273);sy=313.3 if rem else 299.5
        front=ease(.34,.65,-p[1])
        if not front or abs(dx)>79 or abs(y-sy)>62:continue
        # Paired whisker pads give the illustrated cream muzzle thickness
        # in profile. Keep the small philtrum recessed between the lobes.
        pads=math.exp(-((abs(dx)-23)/17.5)**2-((y-sy+2)/13.9)**2)
        chin=math.exp(-(dx/22)**2-((y-sy-(25 if rem else 11))/12)**2)
        offsets[i,1]=-front*(.030*pads+.013*chin)
        if rem:
            # Width is continuous through the mouth wall and tongue floor.
            offsets[i,0]=front*.24*dx/scales*math.exp(-(dx/15.5)**2)*ease(sy+4,sy+18,y)*(1-ease(sy+28,sy+47,y))
    regions=head['sculpt_parts'].split(' | ')
    attr=mesh.attributes['sculpt_part']
    coat_ids={i for poly in mesh.polygons if regions[attr.data[poly.index].value] in ('coat','crown') for i in poly.vertices}
    # Groom the surface in local flow coordinates. The longest side of a
    # lock runs down/back, narrowing to a short point on the silhouette.
    # Root, edge and tip approach the surrounding coat with zero slope.
    guides=[(214,245,-.225,.020,.142,.031),(251,284,-.265,-.014,.173,.042),
            (281,317,-.161,.074,.128,.031),(311,337,-.205,.007,.091,.015)]
    for i in coat_ids:
        x,y,z=basis[i];sg=1 if x>0 else -1
        if abs(x)>.745 and 1.34<z<2.19:
            for root,tip,ya,yb,radius,lift in guides:
                shift=4 if rem else 0
                z0=(floor-root-shift)/scales;z1=(floor-tip-shift)/scales
                dy=yb-ya;dz=z1-z0;length=math.hypot(dy,dz)
                t=((y-ya)*dy+(z-z0)*dz)/(length*length)
                if not 0<t<1:continue
                across=(-(y-ya)*dz+(z-z0)*dy)/length
                width=radius*(1-.58*t)
                envelope=(1-ease(.02,1,abs(across)/width))*ease(0,.72,t)*(1-ease(.74,1,t))
                gain=ease(.74,.91,abs(x))*envelope
                offsets[i]+=[sg*.79*lift*gain,.009*gain,-.014*gain]
        elif z>2.44 and abs(x)<.34:
            xx=x-(.042 if rem else 0);weight=ease(2.44,2.55,z)*math.exp(-((y+.028)/.164)**2)
            for loc,amplitude,width,sweep in [(-.115,.023,.052,.24),(.108,.016,.046,-.18),(-.241,.009,.034,.18)]:
                d=xx-loc-sweep*(y+.028);bump=math.exp(-(d/width)**2)*weight
                offsets[i,2]+=amplitude*bump;offsets[i,0]+=.30*amplitude*bump*(1 if loc>0 else -1)
    original={k.name:points(k.data) for k in keys}
    mesh.vertices.foreach_set('co',(basis+offsets).astype('float32').ravel())
    for k in keys:k.data.foreach_set('co',(original[k.name]+offsets).astype('float32').ravel())
    mesh.update()
    # Transfer the underlying head's broad shading normals onto the short
    # locks, a groom technique that avoids a seam or a dimple at every root.
    kd=KDTree(len(coat_ids))
    for i in coat_ids:kd.insert(Vector(basis[i]),i)
    kd.balance()
    groom_normals={}
    for i in coat_ids:
        x,y,z=basis[i]
        blend=ease(.72,.91,abs(x))*(1-ease(.33,.55,abs(y+.035)))*ease(1.30,1.47,z)*(1-ease(2.06,2.24,z))
        if blend<=.001:continue
        smooth=Vector()
        for _,n,distance in kd.find_range(Vector(basis[i]),.135):
            smooth+=old_normals[n]*math.exp(-.5*(distance/.060)**2)
        if smooth.length_squared>0:
            groom_normals[i]=mesh.vertices[i].normal.lerp(smooth.normalized(),.87*blend).normalized()
    mesh.normals_split_custom_set([groom_normals.get(lo.vertex_index,(0,0,0)) for lo in mesh.loops])
    uv=mesh.uv_layers.active.data
    for f in mesh.polygons:
        label=regions[attr.data[f.index].value]
        if label!='coat' or abs(f.center.x)<.48 or not 1.20<f.center.z<2.17:continue
        side=1 if f.center.x>0 else -1
        for vi,li in zip(f.vertices,f.loop_indices):uv[li].uv=face_uv(mesh.vertices[vi].co,side)
    mat=mesh.materials[0];shader=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    tex=shader.inputs['Base Color'].links[0].from_node;old=tex.image
    tex.image=bpy.data.images.load(str(paint/(who+'-color.png')),check_existing=False);tex.image.pack()
    if old.users==0:bpy.data.images.remove(old)
    if rem:
        separator=shader.inputs['Roughness'].links[0].from_node
        packed=separator.inputs[0].links[0].from_node
        old_map=packed.image
        packed.image=bpy.data.images.load(str(paint/(who+'-orm.png')),check_existing=False)
        packed.image.colorspace_settings.name='Non-Color';packed.image.pack()
        if old_map.users==0:bpy.data.images.remove(old_map)
    # Deepen toe separations in the existing connected skin, above the
    # weight-bearing loops. Pad geometry and limb weights stay aligned.
    cm=coat.data;coords=points(cm.vertices);d=np.zeros_like(coords);tag={}
    for loop in cm.loops:
        u,v=cm.uv_layers.active.data[loop.index].uv
        x=u*2048;y=(1-v)*2048
        for name,(l,t,R,B) in [('foot',(8,1163,960,1469)),('palm',(1032,774,2040,1148))]:
            if l<=x<=R and t<=y<=B:tag[loop.vertex_index]=(name,(x-l-.5)/(R-l-1),(y-t-.5)/(B-t-1))
    for i,(name,u,v) in tag.items():
        x,y,z=coords[i];side=1 if x>0 else -1
        if name=='foot':
            mask=ease(.028,.071,z)*(1-ease(.167,.228,z))*ease(.15,.36,-y)
            groove=math.exp(-(min(abs(u-.695),abs(u-.805))/.021)**2)
            rise=math.exp(-((u-.75)/.037)**2)+.6*math.exp(-((abs(u-.75)-.106)/.04)**2)
            d[i,1]=mask*(.048*groove-.017*rise)
            d[i,2]=mask*(.014*rise+(.019-.042*ease(.068,.136,z))*groove)
        elif .64<v<.99:
            mask=ease(.65,.79,v)*(1-ease(.91,.99,v))*ease(.56,.70,u)
            d[i]=np.array(cm.vertices[i].normal)*(.019*mask)
    # Ease the shoulder crown down from the neck in front view. Fade before
    # the elbow support loops so the stance and limb-control pivots stay put.
    for i,(x,y,z) in enumerate(coords):
        weight=ease(1.045,1.14,z)*(1-ease(1.26,1.34,z))*ease(.30,.63,abs(x))*math.exp(-((y+.045)/.34)**4)
        d[i,0]-=math.copysign(.046*weight,x)
        d[i,2]-=.034*weight
    cm.vertices.foreach_set('co',(coords+d).ravel());cm.update()
    rig['publication']='Master studio v5';head['coat_pass']='paired muzzle pads, wrapped MASTER cheeks, tapered groom'
    scene.frame_set(0);bpy.ops.object.select_all(action='DESELECT');bpy.context.view_layer.objects.active=head
    bpy.ops.wm.save_as_mainfile(filepath=str(out/(who+'.blend')))
    meta.update({'sourceV4':meta['nativeBlendSHA256'],'nativeBlendSHA256':hashlib.sha256((out/(who+'.blend')).read_bytes()).hexdigest(),'cheekLocksPerSide':len(guides),'coatVerticesChanged':int(np.sum(np.linalg.norm(d,axis=1)>1e-6)),'headVerticesChanged':int(np.sum(np.linalg.norm(offsets,axis=1)>1e-6))})
    (out/(who+'-detail.json')).write_text(json.dumps({k:meta[k] for k in ['character','morphs','sourceV4','nativeBlendSHA256','cheekLocksPerSide','coatVerticesChanged','headVerticesChanged']},indent=2))
    print(who,meta['coatVerticesChanged'],meta['headVerticesChanged'],len(coat_ids))
if __name__=='__main__':build(*[Path(x).resolve()for x in sys.argv[sys.argv.index('--')+1:]])

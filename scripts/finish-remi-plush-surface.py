"""Blender: soften only Remi's tail and lower-leg relief after joint reconstruction.
Usage: Blender -b paired/Remi.blend -P this.py -- EMPTY_OUTPUT_DIRECTORY.
The band coordinate runs along the connected tail; no screen-facing projection.
"""
import bpy, importlib.util, json, sys, hashlib
from pathlib import Path
import numpy as np
sys.dont_write_bytecode=True
spec=importlib.util.spec_from_file_location('rings',Path(__file__).with_name('refine-character-limbs-rings.py'))
tools=importlib.util.module_from_spec(spec);spec.loader.exec_module(tools)
out=Path(sys.argv[sys.argv.index('--')+1]).resolve();out.mkdir(exist_ok=True,parents=True)
assert not (out/'Remi.blend').exists()
body=bpy.data.objects['RemiBody'];mesh=body.data
groups,ids,neighbors=tools.helpers.connected_surface(mesh)
w=tools.weights_of(body);p=np.array([mesh.vertices[g[0]].co[:]for g in groups])
sg=lambda x:np.clip(x,0,1)**2*(3-2*np.clip(x,0,1))
# A patch under the tail was following the right shin. Transfer its binding
# from four neighbouring known tail samples before measuring the band coordinate.
from mathutils.kdtree import KDTree
x,y,z=p.T
oldTW=np.array([sum(v for k,v in w[g[0]].items() if k.startswith('tail.')) for g in groups]);head=np.array([w[g[0]].get('head',0) for g in groups])
extra=sg((x-.565)/.205)*sg((1.47-z)/.15)*(1-sg(head/.2))*np.maximum(sg((y+.17)/.13),sg((x-.76)/.16))
tree=KDTree(int((oldTW>.97).sum()))
for i in np.flatnonzero(oldTW>.97):tree.insert(p[i],int(i))
tree.balance();transferred=0
for i in np.flatnonzero(extra>oldTW+.015):
 target=float(extra[i]);neighbours=tree.find_n(p[i],4);pool={}
 for _,j,dist in neighbours:
  for n,v in w[groups[j][0]].items():
   if n.startswith('tail.'):pool[n]=pool.get(n,0)+v/max(dist,.02)
 total=sum(pool.values())
 for ix in groups[i]:
  before=w[ix];remaining=sum(v for n,v in before.items() if not n.startswith('tail.'))
  new={n:v*(1-target)/max(remaining,1e-8) for n,v in before.items() if not n.startswith('tail.')}
  new.update({n:v*target/total for n,v in pool.items()});top=sorted(new.items(),key=lambda kv:-kv[1])[:4];norm=sum(v for n,v in top)
  for n in before:body.vertex_groups[n].remove([ix])
  w[ix]={n:v/norm for n,v in top if v>1e-8}
  for n,v in w[ix].items():body.vertex_groups[n].add([ix],v,'REPLACE')
  transferred+=1
field,coverage,stats=tools.surface_field(body,groups,ids,neighbors,w)
tw=np.array([coverage[g[0]]for g in groups]);x,y,z=p.T
leg=sg((.61-z)/.13)*sg((z-.105)/.10)*sg((.68-abs(x))/.12)*(1-tw)
mask=np.maximum(sg((tw-.36)/.53),leg)
r=np.array([i for i,row in enumerate(neighbors) for _ in row]);c=np.array([j for row in neighbors for j in row])
weight=1/np.maximum(.008,np.linalg.norm(p[r]-p[c],axis=1));den=np.maximum(1e-8,np.bincount(r,weight,minlength=len(p)));q=p.copy()
for amt in [.55,.48,-.22]*6:
 mean=np.column_stack([np.bincount(r,weight*q[c,k],minlength=len(p))/den for k in range(3)])
 q+=amt*mask[:,None]*(mean-q)
# Bound the edit; preserve the original silhouette, ground contact, paws and head.
delta=q-p;dist=np.linalg.norm(delta,axis=1);q=p+delta*np.minimum(1,.036/np.maximum(1e-8,dist))[:,None]
relief=float(np.linalg.norm(q-p,axis=1).max())
# Shepherd the curled tail behind the swinging paw; the root stays seated.
offset=.48*sg((x-.27)/.37)*sg((tw-.05)/.84);q[:,1]+=offset
for i,g in enumerate(groups):
 if mask[i]>.00001 or offset[i]>0:
  for idx in g:mesh.vertices[idx].co=q[i]
# A small sRGB palette strip prevents both normal-map grooves and UV seams
# from breaking a stripe. Keep the toe pads and every original head loop intact.
N=512;h=32;t=np.linspace(0,1,N)
band=sg((t-.164)/.03)*(1-sg((t-.368)/.03))+sg((t-.58)/.03)*(1-sg((t-.801)/.03))
orange=np.array([249,127,42])/255;brown=np.array([127,65,36])/255;foot=np.array([88,47,32])/255
strip=np.ones((h,N,4),np.float32);strip[h//2:,:,:3]=orange+(brown-orange)*band[:,None];strip[:h//2,:,:3]=foot+(orange-foot)*sg((t-.435)/.13)[:,None]
im=bpy.data.images.new('Remi plush palette',N,h,alpha=True);im.colorspace_settings.name='sRGB';im.pixels.foreach_set(strip.ravel());im.file_format='PNG';im.filepath_raw=str(out/'plush-palette.png');im.save()
mat=mesh.materials[0].copy();mat.name='Remi plush tail and legs';bs=mat.node_tree.nodes.get('Principled BSDF');node=bs.inputs['Base Color'].links[0].from_node;node.image=bpy.data.images.load(im.filepath_raw,check_existing=False);node.image.pack();node.extension='EXTEND'
for l in list(bs.inputs['Normal'].links):mat.node_tree.links.remove(l)
mesh.materials.append(mat);mi=len(mesh.materials)-1;uv=mesh.uv_layers.active.data;counts=[0,0]
for f in mesh.polygons:
 ix=list(f.vertices);co=np.array([mesh.vertices[i].co[:]for i in ix])
 tail=np.mean(coverage[ix])>.57
 shin=(not tail and max(coverage[ix])<.035 and co[:,2].max()<.54 and co[:,2].min()>.103 and np.max(abs(co[:,0]))<.69)
 if not tail and not shin:continue
 f.material_index=mi
 for li,i in zip(f.loop_indices,ix):
  xx,yy,zz=mesh.vertices[i].co
  bound=.233-.039*np.clip((yy+.23)/.24,-1,1)-.014*np.clip(abs(abs(xx)-.34)/.25,0,1)
  u=field[i] if tail else np.clip(.5+(zz-bound)/.39,0,1)
  uv[li].uv=(float((u*(N-2)+1)/N),.75 if tail else .25)
 counts[0 if tail else 1]+=1
if mesh.has_custom_normals:
 normals=[(0,0,0) if mask[ids[l.vertex_index]]>.02 else n.vector[:] for l,n in zip(mesh.loops,mesh.corner_normals)];mesh.normals_split_custom_set(normals)
mesh.update()
orig=Path(bpy.data.filepath);r=bpy.data.objects['RemiSkeleton'];r.animation_data.action=bpy.data.actions['RemiIdle'];bpy.context.scene.frame_set(0);bpy.ops.object.select_all(action='DESELECT')
for o in bpy.context.scene.objects:
 if o==r or (o.type=='MESH' and o.find_armature()==r):o.select_set(True)
bpy.context.view_layer.objects.active=r;bpy.ops.wm.save_as_mainfile(filepath=str(out/'Remi.blend'))
bpy.ops.export_scene.gltf(filepath=str(out/'Remi.glb'),export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='ACTIONS',export_force_sampling=True,export_frame_step=2,export_def_bones=True,export_extras=True)
rec={'sourceBlend':str(orig),'tailFaces':counts[0],'shinFaces':counts[1],'maximumReliefShift':relief,'tailSetBack':float(offset.max()),'transferredTailVertices':transferred,'tail':stats,'glbSHA256':hashlib.sha256((out/'Remi.glb').read_bytes()).hexdigest()};(out/'finish.json').write_text(json.dumps(rec,indent=2))

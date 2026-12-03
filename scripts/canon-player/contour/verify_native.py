"""Compare the delivered v3 Blender shape keys/skin against the actual v2 source."""
import bpy,sys,json,hashlib
from pathlib import Path
import numpy as np
oldfile,out=map(Path,sys.argv[sys.argv.index('--')+1:])
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE');meshes={o.data.name:o for o in rig.children if o.type=='MESH'}
def points(d):
 p=np.empty((len(d),3),np.float32);d.foreach_get('co',p.ravel());return p
def uv_values(m):
 d=m.uv_layers.active.data;a=np.empty(2*len(d),np.float32);d.foreach_get('uv',a);return a
with bpy.data.libraries.load(str(oldfile.resolve()),link=False) as (src,dst):
 requested=sorted(meshes);assert set(requested)<=set(src.meshes);dst.meshes=requested.copy()
report={'nonHeadVertexDelta':0.,'nonHeadUVDelta':0.,'nonHeadVertices':0}
for name,prev in zip(requested,dst.meshes):
 o=meshes[name];m=o.data;assert len(prev.vertices)==len(m.vertices)
 a=points(prev.vertices);b=points(m.vertices)
 if not o.name.startswith('01'):
  report['nonHeadVertices']+=len(a);report['nonHeadVertexDelta']=max(report['nonHeadVertexDelta'],float(abs(a-b).max()))
  report['nonHeadUVDelta']=max(report['nonHeadUVDelta'],float(abs(uv_values(prev)-uv_values(m)).max()));continue
 tags=o['sculpt_parts'].split(' | ');reg=m.attributes['sculpt_part'];ids={i for p in m.polygons if tags[reg.data[p.index].value] not in ('coat','crown') for i in p.vertices}
 # Include frontal central fur (the brows, the skin underneath the eyes).
 ids.update(i for i,p in enumerate(a) if abs(p[0])<.50 and p[1]<-.35 and 1.35<p[2]<2.2)
 ii=np.array(sorted(ids));report['protectedFaceVertices']=int(len(ii));report['protectedFaceMaxDisplacement']=float(abs(a[ii]-b[ii]).max())
 prevKeys=prev.shape_keys.key_blocks;nextKeys=m.shape_keys.key_blocks;assert list(prevKeys.keys())==list(nextKeys.keys())
 p0=points(prevKeys[0].data);p1=points(nextKeys[0].data);drift=0.
 for k in prevKeys:
  u=points(k.data);v=points(nextKeys[k.name].data);drift=max(drift,float(abs((v-p1)-(u-p0)).max()))
  report['protectedFaceMaxDisplacement']=max(report['protectedFaceMaxDisplacement'],float(abs(u[ii]-v[ii]).max()))
 report['allExpressionOffsetMaxDelta']=drift;report['headMorphs']=len(prevKeys)-1
out.write_text(json.dumps(report,indent=2)+'\n');print(report)
assert report['protectedFaceMaxDisplacement']<1e-6 and report['allExpressionOffsetMaxDelta']<3e-6
assert report['nonHeadVertexDelta']==report['nonHeadUVDelta']==0

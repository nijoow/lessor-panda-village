"""Blender -b CHARACTER.blend -P this.py -- report.json.
Sample shoulder and tail contact, and paw intersections with all other skin.
"""
import bpy,sys,json
from pathlib import Path
from mathutils.bvhtree import BVHTree
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
meshes=[o for o in bpy.context.scene.objects if o.type=='MESH' and o.find_armature()==rig]
sleeves=[o for o in meshes if 'sleeve' in o.name];assert len(sleeves)==2
body=next(o for o in meshes if o.name in ('RemiBody','RepaNeutralBody'))
tail=next((o for o in meshes if o.name=='Remi curved tail'),None)
who='Remi' if 'Remi' in body.name else 'Repa';scene=bpy.context.scene;report={}
for kind in ('Idle','Walk','Run','Wave','Sit','SitDown','StandUp','Dance','Jump'):
 action=bpy.data.actions[who+kind];rig.animation_data.action=action;st,en=action.frame_range
 frames=[];missTail=0;dg=bpy.context.evaluated_depsgraph_get()
 for k in range(16):
  t=st+(en-st)*k/16;scene.frame_set(int(t),subframe=t-int(t))
  trunk=BVHTree.FromObject(body,dg);rear=BVHTree.FromObject(tail,dg) if tail else None
  if rear and not trunk.overlap(rear):missTail+=1
  for s in sleeves:
   mesh=s.evaluated_get(dg).data;arm=BVHTree.FromObject(s,dg)
   def phases(hits):
    return [sum(mesh.uv_layers.active.data[l].uv.y for l in mesh.polygons[i].loop_indices)/len(mesh.polygons[i].loop_indices)*1.22-.2 for _,i in hits]
   p=phases(trunk.overlap(arm));pt=phases(rear.overlap(arm)) if rear else []
   frames.append((any(u<.32 for u in p),any(u>.7 for u in p+pt),max(p+pt,default=-1)))
 report[kind]={'sampledArms':len(frames),'shoulderNoContact':sum(not f[0] for f in frames),'distalContactCount':sum(f[1] for f in frames),'furthest':max(f[2] for f in frames),'tailRootNoContact':missTail if tail else None}
Path(sys.argv[-1]).write_text(json.dumps(report,indent=2))
for kind in ('Idle','Walk','Run'):
 assert report[kind]['shoulderNoContact']==report[kind]['distalContactCount']==0,(who,kind,report[kind])
 assert not report[kind]['tailRootNoContact'],(who,kind,report[kind])

"""Blender -b CHARACTER.blend -P check_source.py -- REPORT.json.
Examine the editable source, not reference renders. Exclude the attached upper
arm at its shared socket when testing for unwanted intersections.
"""
import bpy,bmesh,json,sys
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sc=bpy.context.scene;rig=next(o for o in sc.objects if o.type=='ARMATURE');who=rig['character']
objs=[o for o in sc.objects if o.type=='MESH'];coat=next(o for o in objs if o.name.startswith('05'));head=next(o for o in objs if o.name.startswith('01'));tail=next(o for o in objs if o.name.startswith('07'))
bow=next((o for o in objs if o.name.startswith('06')),None)
bm=bmesh.new();bm.from_mesh(coat.data);bad=sum(not e.is_manifold for e in bm.edges);seen=set();islands=[]
for v in bm.verts:
 if v in seen:continue
 current=[v];seen.add(v);size=0
 while current:
  v=current.pop();size+=1
  for e in v.link_edges:
   n=e.other_vert(v)
   if n not in seen:seen.add(n);current.append(n)
 islands.append(size)
bm.free();assert len(islands)==1 and bad==0,(islands,bad)
weights=[{coat.vertex_groups[g.group].name:g.weight for g in v.groups}for v in coat.data.vertices]
def aw(i):return sum(w for n,w in weights[i].items() if n.startswith(('upper_arm','clavicle','forearm','paw')))
trunk=[list(p.vertices)for p in coat.data.polygons if max(aw(i)for i in p.vertices)<.04]
hard={s:[list(p.vertices)for p in coat.data.polygons if min(weights[i].get('paw.'+s,0)for i in p.vertices)>.80] for s in ('L','R')}
report={}
for kind in ('Idle','Walk','Run','Wave','SitDown','Sit','StandUp','Dance','Jump'):
 a=bpy.data.actions[who+kind];rig.animation_data.action=a;st,en=a.frame_range
 hits={n:0 for n in ('trunk','head','tail','tailRootDetached','bowLoose')};hits['pawSamples']=0;hits['maxCoatFoldPairs']=None;hits['maxTailFoldPairs']=None
 for k in range(20):
  ph=k/20;t=st+(en-st)*ph;sc.frame_set(int(t),subframe=t-int(t));dg=bpy.context.evaluated_depsgraph_get()
  m=coat.evaluated_get(dg).data;pos=[v.co.copy()for v in m.vertices]
  bodyTree=BVHTree.FromPolygons(pos,trunk);headTree=BVHTree.FromObject(head,dg);tailTree=BVHTree.FromObject(tail,dg)
  if not bodyTree.overlap(tailTree):hits['tailRootDetached']+=1
  if kind in ('Idle','Walk','Run','Wave'):
   for obj,tree,tag in ((coat,BVHTree.FromObject(coat,dg),'maxCoatFoldPairs'),(tail,tailTree,'maxTailFoldPairs')):
    polys=obj.data.polygons;overlaps=sum(1 for i,j in tree.overlap(tree) if i<j and set(polys[i].vertices).isdisjoint(polys[j].vertices))
    hits[tag]=max(hits[tag] or 0,overlaps)
  if bow:
   earTree=BVHTree.FromObject(next(o for o in objs if o.name.startswith('03')),dg)
   bt=BVHTree.FromObject(bow,dg)
   if not(bt.overlap(headTree)or bt.overlap(earTree)):hits['bowLoose']+=1
  for side in ('L','R'):
   p=BVHTree.FromPolygons(pos,hard[side]);hits['pawSamples']+=1
   for name,tr in [('trunk',bodyTree),('head',headTree),('tail',tailTree)]:
    if p.overlap(tr):hits[name]+=1
 report[kind]=hits
path=Path(sys.argv[-1]);path.write_text(json.dumps({'bodyConnectedComponents':len(islands),'openOrNonManifoldBodyEdges':bad,'actions':report},indent=2));print(who,report)

for kind,hits in report.items():
 assert not any(hits[k] for k in ('trunk','head','tail','tailRootDetached','bowLoose')), (who,kind,hits)

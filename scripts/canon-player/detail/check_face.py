"""Check the native face at rest, at partial closure and at combined phoneme extremes."""
import bpy,bmesh,json,sys,math
from pathlib import Path
from mathutils import Vector as V
from mathutils.bvhtree import BVHTree
out=Path(sys.argv[-1]);sc=bpy.context.scene;rig=next(o for o in sc.objects if o.type=='ARMATURE');who=rig['character'];ob=next(o for o in sc.objects if o.name.startswith('01'));me=ob.data
keys=me.shape_keys.key_blocks;labels=ob['sculpt_parts'].split(' | ');fa=me.attributes['sculpt_part'];groups=[labels[v.value] for v in fa.data];shell=[list(p.vertices)for p in me.polygons if groups[p.index] in ('coat','lip rolls','oral cavity')]
bm=bmesh.new();bm.from_mesh(me);nonManifold=sum(not e.is_manifold for e in bm.edges);bm.free()
kb=keys[0];base=[v.co.copy()for v in kb.data];report={}
scales={'Repa':((606-90)/2.7,273,606),'Remi':((619-95)/2.7,269,619)};S,cx,fy=scales[who];faces=[tuple(p.vertices) for p in me.polygons]
regions={s:[(int(i),int(j))for i in range(-16,17,3)for j in range(-18,19,3) if (i/17)**2+(j/19)**2<1] for s in ['L','R']}
cases={'neutral':{},'half':{'Blink.L':.5,'Blink.R':.5},'blink':{'Blink.L':1,'Blink.R':1},'wink':{'Blink.L':1},'smile':{'Smile':1,'BrowUp':1},'open':{'JawOpen':1},'round':{'MouthRound':1},'talk':{'MouthRound':.65,'JawOpen':.9,'BrowUp':.5},'combined':{'MouthRound':1,'JawOpen':1,'Smile':1,'BrowUp':1,'Blink.L':1,'Blink.R':.4}}
for n,weights in cases.items():
 pos=[p.copy() for p in base]
 for k,a in weights.items():
  d=keys[k].data
  for i in range(len(pos)):pos[i]+=(d[i].co-base[i])*a
 tree=BVHTree.FromPolygons(pos,faces);sh=BVHTree.FromPolygons(pos,shell)
 folds=sum(i<j and set(shell[i]).isdisjoint(shell[j]) for i,j in sh.overlap(sh));hits={}
 if who=='Remi':
  for s,xc in [('L',202),('R',342)]:
   hits[s]=0
   for i,j in regions[s]:
    loc=V(((xc+i-cx)/S,-4,(fy-(284+j))/S));hit,_,idx,_=tree.ray_cast(loc,V((0,1,0)));assert hit is not None
    hits[s]+=groups[idx]=='corneal dome'
 area=0
 for f,rg in zip(faces,groups):
  if rg=='oral cavity':
   for j in range(1,len(f)-1):area+=abs((pos[f[j]]-pos[f[0]]).cross(pos[f[j+1]]-pos[f[0]]).y)*.5
 report[n]={'shellFoldPairs':folds,'irisVisible':hits,'cavityProjectedArea':area}
out.write_text(json.dumps({'nonManifoldEdges':nonManifold,'cases':report},indent=2));print(report,nonManifold)
assert nonManifold==0
assert all(v['shellFoldPairs']==0 for v in report.values()), (who,report)
assert report['open']['cavityProjectedArea']>1.08*report['neutral']['cavityProjectedArea']
if who=='Remi':
 assert report['blink']['irisVisible']=={'L':0,'R':0}
 assert report['wink']['irisVisible']['L']==0 and report['wink']['irisVisible']['R']==report['neutral']['irisVisible']['R']
 assert 0<report['half']['irisVisible']['L']<report['neutral']['irisVisible']['L']

"""Write corresponding bind and posed samples for independent GLTFLoader playback."""
from pathlib import Path
import json,sys
import bpy
rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE');w=rig['character']
parts={int(o.name[:2]):o for o in rig.children if o.type=='MESH'}
def axes(p):return [round(p.x,7),round(p.z,7),round(-p.y,7)]
def select(ob,part):
    vals={}
    for l in ob.data.loops:
        u,v=ob.data.uv_layers.active.data[l.index].uv;x,y=2048*u,(1-v)*2048
        if part==5 and 1032<=x<=2040 and 774<=y<=1148:
            a,t=(x-1032.5)/1007,(y-774.5)/373
            key=(ob.data.vertices[l.vertex_index].co.x>0,round(t,3),int(a*7))
        elif part==5 and rig.get('publication') in ('Stride v9','Stride v9.1') and ob.data.vertices[l.vertex_index].co.z<.81:
            index=l.vertex_index
            if index%9:continue
            key=('lower',index)
        elif part==7:
            key=(int((x-975.5)/1064*15),int((y-1163.5)/305*7))
        else:continue
        vals.setdefault(key,l.vertex_index)
    return list(vals.values())
groups=[(parts[j],select(parts[j],j))for j in (5,7)]
bind=[axes(ob.data.vertices[i].co)for ob,ids in groups for i in ids]
shots=[]
for kind in ('Idle','Walk','Run','Jump','Sit','SitDown','StandUp','Wave','Dance'):
    action=bpy.data.actions[w+kind];rig.animation_data.action=action
    end=int(action.frame_range[1]);frames={round(k*end/16)for k in range(16)}
    if kind=='Wave':frames.add(77)
    for frame in sorted(frames):
        bpy.context.scene.frame_set(frame)
        graph=bpy.context.evaluated_depsgraph_get();out=[]
        for ob,ids in groups:
            m=ob.evaluated_get(graph).data
            out.extend(axes(m.vertices[i].co)for i in ids)
        shots.append({'action':w+kind,'time':frame/100,'positions':out})
Path(sys.argv[-1]).write_text(json.dumps({'bind':bind,'shots':shots},separators=(',',':')))

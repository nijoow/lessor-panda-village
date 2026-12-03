"""Author v9 on a verified v8 scene. Only the new native master is written."""
import math
import hashlib
import json
import sys
from pathlib import Path
import bpy
from mathutils import Vector, Quaternion
sys.dont_write_bytecode=True
here=Path(__file__).resolve().parent;sys.path.insert(0,str(here))
from shape import refit, coat_bones, rebuild_cushions, soften_haunch, PALM
from gait import leg, make_frames, smooth, SIDES
ACTIONS=('Idle','Walk','Run','Wave','Jump','SitDown','Sit','StandUp','Dance')
ARMS=('clavicle','upper_arm','forearm','elbow_roll','paw')

def digest(path):return hashlib.sha256(path.read_bytes()).hexdigest()

def capture(rig):
    scene=bpy.context.scene;who=rig['character'];result={}
    for clip in ACTIONS:
        if clip in ('Walk','Run'):continue
        action=bpy.data.actions[who+clip];rig.animation_data.action=action;rows=[]
        end=int(action.frame_range[1])
        # A different knee rest angle still has to hit the old ankle on
        # every non-locomotion frame, including between the old control keys.
        for f in range(end+1):
            scene.frame_set(f)
            def delta(n):
                p=rig.pose.bones[n]
                return p.matrix@p.bone.matrix_local.inverted()
            rotations={n+ '.' + s:delta(n+'.'+s).to_quaternion() for s,_ in SIDES for n in ARMS}
            rotations['spine']=delta('spine').to_quaternion()
            hips={s:rig.pose.bones['thigh.'+s].head.copy() for s,_ in SIDES}
            feet={s:(rig.pose.bones['foot.'+s].head.copy(),delta('foot.'+s).to_quaternion())for s,_ in SIDES}
            haunch={s:delta('haunch.'+s).copy()for s,_ in SIDES}
            slides={s:rig.data.bones['clavicle.'+s].matrix_local.to_quaternion()@rig.pose.bones['clavicle.'+s].location for s,_ in SIDES}
            rows.append((f,rotations,hips,feet,haunch,delta('pelvis').copy(),slides))
        result[clip]=rows
    rig.animation_data.action=None
    return result

def bind(rig,arms):
    bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);bpy.context.view_layer.objects.active=rig
    bpy.ops.object.mode_set(mode='EDIT')
    bones=rig.data.edit_bones
    for name,(head,tail) in arms.items():
        bones[name].head=head;bones[name].tail=tail
    for side,s in SIDES:
        upper,shin=bones['thigh.'+side],bones['shin.'+side]
        knee=shin.head.copy();knee.y=-.226;knee.z=.364
        upper.tail=knee;shin.head=knee
        helper=bones.new('calf_coat.'+side)
        helper.head=knee;helper.tail=knee.lerp(shin.tail,.57)
        helper.parent=bones['pelvis'];helper.use_deform=True
    bpy.ops.object.mode_set(mode='OBJECT')

class Baker:
    def __init__(self,rig):
        self.rig=rig;self.last={}
        self.bind={b.name:b.matrix_local.to_quaternion()for b in rig.data.bones}
    def rotation(self,n,parent,world,f):
        basis=self.bind[n]
        key=basis.inverted()@parent.inverted()@world@basis;key.normalize()
        if n in self.last:key.make_compatible(self.last[n])
        self.last[n]=key.copy();p=self.rig.pose.bones[n];p.rotation_mode='QUATERNION'
        p.rotation_quaternion=key;p.keyframe_insert('rotation_quaternion',frame=f,group=n)
    def translate(self,n,v,f):
        p=self.rig.pose.bones[n]
        p.location=self.bind[n].inverted()@v;p.keyframe_insert('location',frame=f,group=n)

def retain_performances(rig,snapshots):
    for clip,rows in snapshots.items():
        rig.animation_data.action=bpy.data.actions[rig['character']+clip];writer=Baker(rig)
        for f,orient,hips,feet,haunch,pelvis,slides in rows:
            writer.translate("tail.01", Vector((0,0,0)), f)
            for side,s in SIDES:
                if clip=='Wave' and side=='R':
                    t=f/rows[-1][0]
                    lift=smooth(t/.23)*smooth((1-t)/.24)
                    # Open the whole gesture slightly toward the camera. All
                    # distal sections rotate together, without wringing the wrist.
                    turn=Quaternion((0,0,1),math.radians(-8.5*lift))
                    for segment in ('upper_arm','elbow_roll','forearm','paw'):
                        n=segment+'.R'
                        orient[n]=turn@orient[n]
                for kind in ARMS:
                    n=kind+'.'+side
                    writer.rotation(n,orient[rig.pose.bones[n].parent.name],orient[n],f)
                slide=slides[side].copy()
                if clip=='Wave' and side=='R':
                    # The shoulder now rests farther back; clear the cheek on lift.
                    t=f/rows[-1][0]
                    h=smooth(t/.23)*smooth((1-t)/.24)
                    slide+=Vector((.034*h,-.062*h,-.012*h))
                writer.translate('clavicle.'+side,slide,f)
                point,footrot=feet[side]
                thigh,shin,_,_=leg(rig.data.bones,side,hips[side],point)
                writer.rotation('thigh.'+side,pelvis.to_quaternion(),thigh,f)
                writer.rotation('shin.'+side,thigh,shin,f)
                writer.rotation('foot.'+side,shin,footrot,f)
                n='calf_coat.'+side;bone=rig.data.bones[n];d=haunch[side]
                writer.rotation(n,pelvis.to_quaternion(),d.to_quaternion(),f)
                wanted=d@bone.head_local;parentPoint=pelvis@bone.head_local
                writer.translate(n,pelvis.to_quaternion().inverted()@(wanted-parentPoint),f)

def animate_gaits(rig,parts,config):
    for clip in ('Walk','Run'):
        a=bpy.data.actions[rig['character']+clip];rig.animation_data.action=a
        end=int(a.frame_range[1]);new_end=config[clip.lower()]['frames'];writer=Baker(rig)
        for layer in a.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    if bag.slot_handle==rig.animation_data.action_slot.handle:
                        for fc in list(bag.fcurves):bag.fcurves.remove(fc)
                    else:
                        for fc in bag.fcurves:
                            for key in fc.keyframe_points:
                                key.co.x*=new_end/end;key.handle_left.x*=new_end/end;key.handle_right.x*=new_end/end
                            fc.update()
        for p in rig.pose.bones:p.location=(0,0,0);p.rotation_quaternion=Quaternion()
        for f,world,translations in make_frames(rig,parts,clip,config[clip.lower()]):
            for name,rotation in world.items():
                parent=rig.pose.bones[name].parent
                writer.rotation(name,world[parent.name] if parent else Quaternion(),rotation,f)
            for name,translation in translations.items():writer.translate(name,translation,f)
        for layer in a.layers:
            for strip in layer.strips:
                bag=strip.channelbag(rig.animation_data.action_slot)
                for fc in bag.fcurves:
                    for point in fc.keyframe_points:point.interpolation='LINEAR'
        assert abs(a.frame_range[1]-new_end)<.001,(clip,a.frame_range[:])
    rig.animation_data.action=bpy.data.actions[rig['character']+'Idle'];bpy.context.scene.frame_set(0)

def main():
    out=Path(sys.argv[-1]).resolve();out.mkdir(exist_ok=True,parents=True)
    original=Path(bpy.data.filepath);who=original.stem;target=out/original.name
    if target.exists():raise FileExistsError(target)
    old=json.loads(original.with_name(who+'-detail.json').read_text());assert digest(original)==old['nativeBlendSHA256']
    rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
    parts={int(o.name[:2]):o for o in rig.children if o.type=='MESH'}
    snapshots=capture(rig);axes=refit(parts[5],rig,who=='Remi')
    bind(rig,axes);coat_bones(parts[5],rig);soften_haunch(parts[5])
    rebuild_cushions(parts[5],parts[8],rig,who=='Remi',palm_u=PALM)
    parts={int(o.name[:2]):o for o in rig.children if o.type=='MESH'}
    retain_performances(rig,snapshots)
    config=json.loads((here.parents[2]/'src/constants/playerStride.json').read_text())
    animate_gaits(rig,parts,config)
    rig['publication']='Stride v9'
    bpy.ops.wm.save_as_mainfile(filepath=str(target))
    info={'character':who,'sourceV8':old['nativeBlendSHA256'],'nativeBlendSHA256':digest(target),'morphs':old['morphs']}
    (out/(who+'-detail.json')).write_text(json.dumps(info,indent=2)+'\n')
if __name__=='__main__':main()

"""Review the same exported GLB with fixed portrait, profile, gameplay and raking-light cameras.
Blender -b -P render.py -- model.glb out_dir [motion].
"""
import bpy,sys,math
from mathutils import Vector as V
from pathlib import Path
args=sys.argv[sys.argv.index('--')+1:];src,out=Path(args[0]).resolve(),Path(args[1]).resolve();out.mkdir(exist_ok=True,parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True);sc=bpy.context.scene;sc.render.fps=100;bpy.ops.import_scene.gltf(filepath=str(src))
rig=next(o for o in sc.objects if o.type=='ARMATURE');who=rig.get('character',src.stem)
for o in sc.objects:
 if o.type=='MESH' and o.find_armature()!=rig:o.hide_render=True
 if o.type=='MESH' and o.data.shape_keys and o.data.shape_keys.animation_data:
  for tr in o.data.shape_keys.animation_data.nla_tracks:tr.mute=True
  o.data.shape_keys.animation_data.action=None
for tr in rig.animation_data.nla_tracks:tr.mute=True
sc.render.engine='CYCLES';sc.cycles.samples=16;sc.cycles.use_denoising=True;sc.cycles.device='CPU';sc.view_settings.view_transform='Standard'
sc.world=bpy.data.worlds.new('Neutral studio');sc.world.use_nodes=True;bg=sc.world.node_tree.nodes['Background'];bg.inputs[0].default_value=(.88,.90,.92,1);bg.inputs[1].default_value=.53
def lamp(pos,w,size,tint):
 bpy.ops.object.light_add(type='AREA',location=pos);o=bpy.context.object;o.data.energy=w;o.data.shape='DISK';o.data.size=size;o.data.color=tint;o.rotation_euler=(V((0,-.15,1.82))-o.location).to_track_quat('-Z','Y').to_euler();return o
main=lamp((-3.1,-4.4,5.7),265,3.8,(1,.955,.90));lamp((3.4,-3.6,2.9),100,3.8,(.93,.96,1));lamp((1.5,2.7,4.1),155,3.6,(1,.93,.85))
bpy.ops.object.camera_add();c=bpy.context.object;sc.camera=c;c.data.type='ORTHO'
sc.render.film_transparent=True;sc.render.image_settings.file_format='PNG';sc.render.image_settings.color_mode='RGBA'
def setpose(kind,phase):
 a=bpy.data.actions[who+kind];rig.animation_data.action=a
 st,en=a.frame_range;t=st+(en-st)*phase;sc.frame_set(int(t),subframe=t-int(t))
def expression(values):
 for ob in sc.objects:
  if ob.type!='MESH' or not ob.data.shape_keys:continue
  for key in list(ob.data.shape_keys.key_blocks)[1:]:key.value=values.get(key.name,0)
def shoot(name,ctr,direction,sz,wh):
 target=V(ctr);c.location=target+V(direction);c.rotation_euler=(target-c.location).to_track_quat('-Z','Y').to_euler();c.data.ortho_scale=sz
 sc.render.resolution_x,sc.render.resolution_y=wh;sc.render.resolution_percentage=100;sc.render.filepath=str(out/(who+'-'+name+'.png'));bpy.ops.render.render(write_still=True)
setpose('Idle',0);expression({})
for name,center,direction,size,res in [
 ('portrait',(0,-.20,1.97),(0,-8,.025),2.32,(800,612)),
 ('three-quarter',(.12,-.22,1.94),(4.35,-8,.12),2.40,(800,612)),
 ('profile',(0,-.04,1.93),(8,-.25,0),2.42,(800,612)),
 ('full',(.34,.06,1.35),(0,-8,.03),3.28,(620,590)),
 ('underside',(.35,-.03,1.12),(4,-8,-2),3.7,(580,505))]:
 if name=='underside':setpose('Wave',.50)
 shoot(name,center,direction,size,res)
if 'expressions' in args:
 setpose('Idle',0)
 for name,values in [('blink',{'Blink.L':1.,'Blink.R':1.}),('speak',{'JawOpen':.9,'MouthRound':.65,'BrowUp':.45}),('smile',{'Smile':.9,'BrowUp':.55,'Blink.L':.18,'Blink.R':.18})]:
  expression(values);shoot(name,(.055,-.20,1.92),(2.3,-8,.04),2.29,(720,565))
 expression({})
if 'motion' in args:
 sc.cycles.samples=6
 for kind in ['Walk','Run']:
  for i in range(12):
   setpose(kind,i/12);shoot(f'{kind}-{i:02}',(.33,.25,1.36),(3.4,-8,.38),3.86,(402,396))
if 'reel' in args:
 # A short continuous acting test: blink, smile, rounded and open vowel,
 # then a wink. Camera motion reveals the true lip depth and corneal response.
 sc.cycles.samples=8
 def envelope(t,a,b,c,d):
  ease=lambda x:max(0,min(1,x))**2*(3-2*max(0,min(1,x)))
  return ease((t-a)/(b-a))*(1-ease((t-c)/(d-c)))
 for i in range(48):
  t=i/48;setpose('Idle',t);blink=envelope(t,.10,.145,.17,.225)
  expression({'Blink.L':max(blink,envelope(t,.745,.81,.865,.96)),'Blink.R':blink,
   'Smile':.73*envelope(t,.19,.31,.40,.55)+.40*envelope(t,.71,.81,.90,.99),
   'JawOpen':.78*envelope(t,.41,.50,.64,.745),'MouthRound':.75*envelope(t,.51,.57,.64,.74),
   'BrowUp':.38*envelope(t,.20,.29,.71,.83)})
  a=.105+.28*math.sin(t*2*math.pi);shoot(f'acting-{i:02}',(.035,-.22,1.97),(8*math.sin(a),-8*math.cos(a),.12),2.48,(494,375))

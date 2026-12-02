import bpy,sys,json,numpy as np
from pathlib import Path
from mathutils import Vector
sys.path.insert(0,str(Path(__file__).parent));from glb_tools import *
BASE=Path(__file__).resolve().parents[1];OUT=BASE/'proof/movement';OUT.mkdir(exist_ok=True)
SRC=BASE/'public/motion/neutral-v2/lionel-messi';spec=json.loads((SRC/'rig.json').read_text());poses=json.loads((BASE/'proof/messi-poses.json').read_text());doc,blob=read_glb(SRC/'neutral.glb')
selected=sys.argv[sys.argv.index('--')+1:]if '--'in sys.argv else ['kick-0.3','kick-0.5','run-0.3','run-0.5','header-0.5','celebrate-0.5','crouch-0.5']
for key in selected:
 pose=poses[key];real=np.asarray(pose['real']).reshape(-1,4);dual=np.asarray(pose['dual']).reshape(-1,4);data=bytearray(blob)
 for primitive,w in zip(primitives(doc),spec['meshWeights']):
  n=w['count'];raw=(SRC/Path(w['url']).name).read_bytes();ids=np.frombuffer(raw,dtype='u1',count=n*4).reshape(-1,4);weights=np.frombuffer(raw,dtype='<f4',offset=w['indexBytes']).reshape(-1,4)
  rs=real[ids];ds=dual[ids];weights=weights*np.where((rs[:,0,None,:]*rs).sum(-1)<0,-1,1);r=(rs*weights[:,:,None]).sum(1);d=(ds*weights[:,:,None]).sum(1);length=np.linalg.norm(r,axis=1)[:,None];r/=length;d/=length;d-=r*(r*d).sum(1)[:,None]
  pos=accessor(doc,data,primitive['attributes']['POSITION']);pos[:]=pos+2*np.cross(r[:,:3],np.cross(r[:,:3],pos)+r[:,3,None]*pos)+2*(r[:,3,None]*d[:,:3]-d[:,3,None]*r[:,:3]+np.cross(r[:,:3],d[:,:3]))
  if 'NORMAL'in primitive['attributes']:
   normal=accessor(doc,data,primitive['attributes']['NORMAL']);normal[:]=normal+2*np.cross(r[:,:3],np.cross(r[:,:3],normal)+r[:,3,None]*normal)
 write_glb(OUT/'posed-temp.glb',doc,data)
 bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False);bpy.data.orphans_purge(do_recursive=True);bpy.ops.import_scene.gltf(filepath=str(OUT/'posed-temp.glb'))
 scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=16;scene.world.color=(.14,.14,.14);scene.render.resolution_x=760;scene.render.resolution_y=850;scene.render.resolution_percentage=100;scene.view_settings.view_transform='Standard'
 for loc,power,size in [((3,-4,5),650,5),((-3,-1,3),450,4),((0,4,3),550,3)]:
  bpy.ops.object.light_add(type='AREA',location=loc);bpy.context.object.data.energy=power;bpy.context.object.data.size=size
 bpy.ops.object.camera_add(location=(2,-5,1.1));camera=bpy.context.object;scene.camera=camera;camera.data.type='ORTHO';camera.data.ortho_scale=2.8;camera.rotation_euler=(Vector((0,0,0))-camera.location).to_track_quat('-Z','Y').to_euler();scene.render.filepath=str(OUT/(key+'.png'));bpy.ops.render.render(write_still=True)
print('Movement review images complete',flush=True)

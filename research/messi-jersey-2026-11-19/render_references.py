import bpy,sys
from pathlib import Path
from mathutils import Vector
BASE=Path(__file__).resolve().parent;ROOT=Path('D:/codingclassfinal/ballondor/public')
for pid in ['lionel-messi','cristiano-ronaldo','kaka','luka-modric']:
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False);bpy.data.orphans_purge(do_recursive=True)
    bpy.ops.import_scene.gltf(filepath=str(ROOT/'motion/neutral-v2'/pid/'neutral.glb'))
    scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=16;scene.world.color=(.15,.15,.15);scene.render.resolution_x=650;scene.render.resolution_y=800;scene.render.resolution_percentage=100;scene.view_settings.view_transform='Standard'
    for loc,power,size in [((2,-4,4),550,4),((-3,-2,2),330,4),((0,3,3),450,3)]:
        bpy.ops.object.light_add(type='AREA',location=loc);bpy.context.object.data.energy=power;bpy.context.object.data.size=size
    bpy.ops.object.camera_add();cam=bpy.context.object;cam.data.type='ORTHO';cam.data.ortho_scale=1.04;scene.camera=cam
    for name,loc in [('front',(0,-5,.33)),('side',(5,0,.33))]:
        cam.location=loc;cam.rotation_euler=(Vector((0,0,.33))-cam.location).to_track_quat('-Z','Y').to_euler();scene.render.filepath=str(BASE/'proof'/f'{pid}-{name}.png');bpy.ops.render.render(write_still=True)
print('Reference renders complete',flush=True)

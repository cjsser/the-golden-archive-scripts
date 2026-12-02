import bpy, sys, math
from pathlib import Path
from mathutils import Vector

source, destination = sys.argv[sys.argv.index('--')+1:][:2]
destination=Path(destination);destination.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=source)
scene=bpy.context.scene
for obj in scene.objects:
 if obj.type=='ARMATURE': obj.data.pose_position='REST'
meshes=[o for o in scene.objects if o.type=='MESH']
corners=[o.matrix_world@Vector(c) for o in meshes for c in o.bound_box]
lo=Vector(tuple(min(v[i] for v in corners)for i in range(3)));hi=Vector(tuple(max(v[i] for v in corners)for i in range(3)));center=(lo+hi)/2
height=hi.z-lo.z
scene.render.engine='CYCLES';scene.cycles.samples=20
scene.world.color=(.18,.18,.18);scene.render.resolution_x=850;scene.render.resolution_y=850;scene.render.resolution_percentage=100
scene.view_settings.view_transform='Standard'
for loc,power,size in [((2,-3,3),500,4),((-3,-1,2),300,4),((0,4,3),450,3)]:
 bpy.ops.object.light_add(type='AREA',location=center+Vector(loc)*(height/2));bpy.context.object.data.energy=power*(height/2)**2;bpy.context.object.data.size=size*(height/2)
bpy.ops.object.camera_add();camera=bpy.context.object;scene.camera=camera;camera.data.type='ORTHO';camera.data.ortho_scale=height*1.25
for name,loc in [('front',(0,-4,.02)),('side',(4,0,.02)),('back',(0,4,.02)),('threequarter',(2.3,-4,.2))]:
 camera.location=center+Vector(loc)*height;camera.rotation_euler=(center-camera.location).to_track_quat('-Z','Y').to_euler()
 scene.render.filepath=str(destination/(name+'.png'));bpy.ops.render.render(write_still=True)
print('RENDERED',source,flush=True)

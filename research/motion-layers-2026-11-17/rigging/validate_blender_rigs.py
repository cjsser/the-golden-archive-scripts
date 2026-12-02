import bpy,json,math
from pathlib import Path
from mathutils import Vector
ROOT=Path(r'C:\Users\janch\Documents\Codex\2026-11-05\g\work\motion-rigs')
report=[]
for path in sorted((ROOT/'rigs').glob('*-rigged.glb')):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    bpy.context.scene.frame_set(0)
    armatures=[o for o in bpy.context.scene.objects if o.type=='ARMATURE'];meshes=[o for o in bpy.context.scene.objects if o.type=='MESH' and len(o.vertex_groups)==19]
    assert len(armatures)==1,(path.name,'armatures',len(armatures))
    arm=armatures[0];assert len(arm.data.bones)==19
    assert len(bpy.data.actions)==3,(path.name,'animationCount',len(bpy.data.actions))
    assert len(meshes)>=1
    assert all(any(m.type=='ARMATURE'for m in o.modifiers)for o in meshes)
    deps=bpy.context.evaluated_depsgraph_get();diff=0.0
    for obj in meshes:
        ev=obj.evaluated_get(deps);mesh=ev.to_mesh()
        assert len(mesh.vertices)==len(obj.data.vertices)
        diff=max(diff,max((a.co-b.co).length for a,b in zip(mesh.vertices,obj.data.vertices)))
        ev.to_mesh_clear()
    assert diff<1e-4,(path.name,'restDelta',diff)
    arm.pose.bones['leftForeArm'].rotation_mode='XYZ';arm.pose.bones['leftForeArm'].rotation_euler.x=.2
    bpy.context.view_layer.update()
    for obj in meshes:
        ev=obj.evaluated_get(bpy.context.evaluated_depsgraph_get());mesh=ev.to_mesh();assert all(math.isfinite(x)for v in mesh.vertices for x in v.co);ev.to_mesh_clear()
    report.append({'player':path.stem.replace('-rigged',''),'boneCount':19,'animationCount':len(bpy.data.actions),'restVertexDelta':diff,'armatureModifiers':True,'diagnosticPoseFinite':True})
    print('RIG_VALID',path.name,flush=True)
(ROOT/'blender-rig-verification.json').write_text(json.dumps({'blenderVersion':bpy.app.version_string,'passed':len(report),'results':report},indent=2))
print('VERIFIED',len(report),'skeletal GLBs')

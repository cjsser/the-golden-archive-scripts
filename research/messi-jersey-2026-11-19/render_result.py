import bpy,sys,json,numpy as np
from pathlib import Path
from mathutils import Vector
BASE=Path(__file__).resolve().parent;PREV=BASE.parent/'messi-neutral-rebuild-20261119'
sys.path.insert(0,str(PREV/'scripts'));from glb_tools import *
poses=json.loads((PREV/'proof/messi-poses.json').read_text())
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else ['rest','celebrate-0.5','crouch-0.5']
clay='--clay' in args;museum='--museum' in args;args=[key for key in args if not key.startswith('--')]
prefix=('museum-' if museum else '')+('clay-' if clay else '')
for key in args:
    folder=BASE/'public/motion'/('museum-v3' if museum else 'neutral-v2')/'lionel-messi';doc,blob=read_glb(folder/'neutral.glb');spec=json.loads((folder/'rig.json').read_text())
    if key!='rest':
        pose=poses[key];real=np.asarray(pose['real']).reshape(-1,4);dual=np.asarray(pose['dual']).reshape(-1,4)
        for prim,item in zip(primitives(doc),spec['meshWeights']):
            raw=(folder/Path(item['url']).name).read_bytes();n=item['count'];ids=np.frombuffer(raw,dtype='u1',count=n*4).reshape(-1,4);w=np.frombuffer(raw,dtype='<f4',offset=item['indexBytes']).reshape(-1,4);rs=real[ids];ds=dual[ids];w=w*np.where((rs[:,0,None,:]*rs).sum(-1)<0,-1,1);r=(rs*w[:,:,None]).sum(1);d=(ds*w[:,:,None]).sum(1);length=np.linalg.norm(r,axis=1)[:,None];r/=length;d/=length;d-=r*(r*d).sum(1)[:,None]
            p=accessor(doc,blob,prim['attributes']['POSITION']);p[:]=p+2*np.cross(r[:,:3],np.cross(r[:,:3],p)+r[:,3,None]*p)+2*(r[:,3,None]*d[:,:3]-d[:,3,None]*r[:,:3]+np.cross(r[:,:3],d[:,:3]));norm=accessor(doc,blob,prim['attributes']['NORMAL']);norm[:]=norm+2*np.cross(r[:,:3],np.cross(r[:,:3],norm)+r[:,3,None]*norm)
    temp=BASE/'proof/posed.glb';write_glb(temp,doc,blob)
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False);bpy.data.orphans_purge(do_recursive=True);bpy.ops.import_scene.gltf(filepath=str(temp))
    if clay:
        material=bpy.data.materials.new('Plaster inspection');material.diffuse_color=(.65,.63,.59,1);material.use_nodes=True
        shader=material.node_tree.nodes.get('Principled BSDF');shader.inputs['Base Color'].default_value=(.65,.63,.59,1);shader.inputs['Roughness'].default_value=.72
        for obj in bpy.context.scene.objects:
            if obj.type=='MESH':
                obj.data.materials.clear();obj.data.materials.append(material)
    scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=24;scene.world.color=(.15,.15,.15);scene.render.resolution_x=650;scene.render.resolution_y=800;scene.render.resolution_percentage=100;scene.view_settings.view_transform='Standard'
    for loc,power,size in [((2,-4,4),550,4),((-3,-2,2),330,4),((0,3,3),450,3)]:
        bpy.ops.object.light_add(type='AREA',location=loc);bpy.context.object.data.energy=power;bpy.context.object.data.size=size
    bpy.ops.object.camera_add();cam=bpy.context.object;cam.data.type='ORTHO';cam.data.ortho_scale=1.04;scene.camera=cam
    for name,loc in [('front',(0,-5,.33)),('side',(5,0,.33))]:
        cam.location=loc;cam.rotation_euler=(Vector((0,0,.33))-cam.location).to_track_quat('-Z','Y').to_euler();scene.render.filepath=str(BASE/'proof'/f'after-{prefix}{key}-{name}.png');bpy.ops.render.render(write_still=True)
print('New jersey renders complete',flush=True)

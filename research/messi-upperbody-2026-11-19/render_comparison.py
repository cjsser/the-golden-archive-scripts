import bpy,sys,json,numpy as np
from pathlib import Path
from mathutils import Vector
BASE=Path(__file__).resolve().parent;PREV=BASE.parent/'messi-neutral-rebuild-20261119'
sys.path.insert(0,str(PREV/'scripts'));from glb_tools import *
poses=json.loads((PREV/'proof/messi-poses.json').read_text())
keys=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else ['run-0.5','celebrate-0.3','celebrate-0.5','crouch-0.5']
def deform(doc,blob,folder,spec,pose):
    real=np.asarray(pose['real']).reshape(-1,4);dual=np.asarray(pose['dual']).reshape(-1,4);data=bytearray(blob)
    for primitive,item in zip(primitives(doc),spec['meshWeights']):
        n=item['count'];raw=(folder/Path(item['url']).name).read_bytes();ids=np.frombuffer(raw,dtype='u1',count=n*4).reshape(-1,4);w=np.frombuffer(raw,dtype='<f4',offset=item['indexBytes']).reshape(-1,4)
        rs=real[ids];ds=dual[ids];w=w*np.where((rs[:,0,None,:]*rs).sum(-1)<0,-1,1)
        r=(rs*w[:,:,None]).sum(1);d=(ds*w[:,:,None]).sum(1);length=np.linalg.norm(r,axis=1)[:,None];r/=length;d/=length;d-=r*(r*d).sum(1)[:,None]
        p=accessor(doc,data,primitive['attributes']['POSITION']);p[:]=p+2*np.cross(r[:,:3],np.cross(r[:,:3],p)+r[:,3,None]*p)+2*(r[:,3,None]*d[:,:3]-d[:,3,None]*r[:,:3]+np.cross(r[:,:3],d[:,:3]))
        normal=accessor(doc,data,primitive['attributes']['NORMAL']);normal[:]=normal+2*np.cross(r[:,:3],np.cross(r[:,:3],normal)+r[:,3,None]*normal)
    return data
for key in keys:
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False);bpy.data.orphans_purge(do_recursive=True)
    for i,version in enumerate(['before','public']):
        folder=BASE/version/'motion/neutral-v2/lionel-messi';spec=json.loads((folder/'rig.json').read_text());doc,blob=read_glb(folder/'neutral.glb');data=deform(doc,blob,folder,spec,poses[key]);temp=BASE/'proof'/('posed-'+version+'.glb');write_glb(temp,doc,data)
        bpy.ops.import_scene.gltf(filepath=str(temp));objects=list(bpy.context.selected_objects)
        for obj in objects:
            if obj.parent is None:obj.location.x+=(-.8 if i==0 else .8)
            if obj.type=='MESH':
                # Recalculate smooth geometric normals to isolate deformation from maps.
                for polygon in obj.data.polygons:polygon.use_smooth=True
                mat=bpy.data.materials.new('Neutral clay');mat.use_nodes=True;bs=mat.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(.48,.51,.54,1);bs.inputs['Roughness'].default_value=.65;obj.data.materials.clear();obj.data.materials.append(mat)
    scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=24;scene.world.color=(.13,.13,.13);scene.render.resolution_x=1500;scene.render.resolution_y=800;scene.render.resolution_percentage=100;scene.view_settings.view_transform='Standard'
    for loc,power,size in [((2,-4,5),850,4),((-3,-1,3),450,4),((0,4,3),550,3)]:
        bpy.ops.object.light_add(type='AREA',location=loc);bpy.context.object.data.energy=power;bpy.context.object.data.size=size
    bpy.ops.object.camera_add(location=(0,-5,.35));cam=bpy.context.object;scene.camera=cam;cam.data.type='ORTHO';cam.data.ortho_scale=3.1;cam.rotation_euler=(Vector((0,0,.35))-cam.location).to_track_quat('-Z','Y').to_euler();scene.render.filepath=str(BASE/'proof'/('compare-'+key+'.png'));bpy.ops.render.render(write_still=True)
print('Comparison renders complete',flush=True)

"""Standalone exhibition interpretation of the Ballon d'Or, never an official scan.

Reference: Mellerio's account of the chased 32-panel brass ball, gold finish,
and unique natural pyrite support. Run in a fresh background Blender process.
All outputs stay beside this script; existing exhibition assets are untouched.
"""
import bpy, bmesh, math, random, json, pathlib, hashlib, tempfile
import numpy as np
from mathutils import Vector, Matrix
from mathutils.noise import multi_fractal, noise_vector

OUT = pathlib.Path(__file__).resolve().parent
(OUT/'temp').mkdir(exist_ok=True)
tempfile.tempdir=str(OUT/'temp')
random.seed(19562026)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = 'Refined golden trophy / independent exhibition study'
scene.render.engine = 'CYCLES'
scene.cycles.samples = 64
scene.cycles.use_denoising = True
scene.cycles.device = 'CPU'
scene.render.resolution_x = 1100
scene.render.resolution_y = 1200
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.film_transparent = True
scene.world = bpy.data.worlds.new('Neutral photographic studio')
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.34,.37,.42,1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value = .32
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'

trophy = bpy.data.collections.new('TROPHY / EXPORT')
scene.collection.children.link(trophy)
studio = bpy.data.collections.new('STUDIO / NOT EXPORTED')
scene.collection.children.link(studio)

def move(obj, target):
    for c in list(obj.users_collection): c.objects.unlink(obj)
    target.objects.link(obj)
    return obj

def material(name, color, metallic, rough):
    m=bpy.data.materials.new(name); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*color,1)
    p.inputs['Metallic'].default_value=metallic
    p.inputs['Roughness'].default_value=rough
    return m

def image(name, pixels, colorspace):
    h,w,_=pixels.shape
    im=bpy.data.images.new(name,width=w,height=h,alpha=True)
    im.colorspace_settings.name=colorspace
    im.pixels.foreach_set(pixels.astype(np.float32).ravel())
    im.filepath_raw=str(OUT/(name+'.png')); im.file_format='PNG'; im.save(); im.pack()
    return im

# A subtle brushed/polished surface survives GLB export as genuine PBR maps.
# No lighting is painted into the texture: reflections come from the viewer.
N=1024
rng=np.random.default_rng(1956)
yy,xx=np.mgrid[0:N,0:N].astype(np.float32)/N
grain=rng.normal(0,1,(N,N)).astype(np.float32)
striations=np.sin((yy+.002*np.sin(xx*32))*math.tau*520)
rough=np.clip(.225+.012*grain+.009*striations+.008*np.sin(xx*18+yy*25),.17,.29)
roughrgba=np.ones((N,N,4),dtype=np.float32); roughrgba[:,:,:3]=rough[:,:,None]
normal=np.ones((N,N,4),dtype=np.float32)
normal[:,:,0]=.5+.007*rng.normal(size=(N,N))
normal[:,:,1]=.5+.006*striations
normal[:,:,2]=1
roughmap=image('gold-micro-roughness',roughrgba,'Non-Color')
normalmap=image('gold-micro-normal',normal,'Non-Color')
gold=material('Gold / polished warm metal',(.86,.565,.185),1,.225)
nodes=gold.node_tree.nodes; links=gold.node_tree.links; p=nodes.get('Principled BSDF')
rt=nodes.new('ShaderNodeTexImage');rt.image=roughmap
links.new(rt.outputs['Color'],p.inputs['Roughness'])
nt=nodes.new('ShaderNodeTexImage');nt.image=normalmap
nm=nodes.new('ShaderNodeNormalMap');nm.inputs['Strength'].default_value=.32
links.new(nt.outputs['Color'],nm.inputs['Color']); links.new(nm.outputs['Normal'],p.inputs['Normal'])
seam=material('Gold / recessed chased seams',(.49,.285,.065),1,.31)
base_mats=[material('Pyrite / crystalline brass %02d'%i,(.27+i*.013,.228+i*.010,.112+i*.007),.92,.22+i*.014) for i in range(10)]
matrix_mat=material('Pyrite / shadowed natural matrix',(.13,.114,.068),.72,.43)
footmat=material('Gold / understated support plate',(.44,.285,.08),1,.28)

root=bpy.data.objects.new('Trophy',None);trophy.objects.link(root)
root['representation']='Independent procedural interpretation; not an official product scan'
root['craft_reference']='https://www.mellerio.fr/blogs/news/mellerio-realise-the-ballon-dor'
root['panels']=32
root['support']='Natural pyrite interpretation, varied cubic crystal sizes'

def mesh(name, vertices, faces, mat, smooth=False, uvs=False):
    data=bpy.data.meshes.new(name); data.from_pydata(vertices,[],faces); data.update()
    obj=bpy.data.objects.new(name,data); trophy.objects.link(obj); obj.parent=root
    data.materials.append(mat)
    for face in data.polygons: face.use_smooth=smooth
    if uvs:
        uv=data.uv_layers.new(name='Surface UV')
        for face in data.polygons:
            vals=[]
            for index in face.vertices:
                v=Vector(vertices[index])-Vector((0,0,BALL_Z));v.normalize()
                vals.append([(math.atan2(v.y,v.x)/math.tau)%1, math.asin(max(-1,min(1,v.z)))/math.pi+.5])
            if max(v[0] for v in vals)-min(v[0] for v in vals)>.5:
                for v in vals:
                    if v[0]<.5:v[0]+=1
            for loop,val in zip(face.loop_indices,vals):uv.data[loop].uv=val
    return obj

# Exact truncated icosahedron topology: twelve pentagons, twenty hexagons.
bm=bmesh.new();bmesh.ops.create_icosphere(bm,subdivisions=1,radius=1)
bm.verts.ensure_lookup_table();bm.faces.ensure_lookup_table()
iv=[v.co.copy().normalized() for v in bm.verts]
it=[[v.index for v in f.verts] for f in bm.faces];bm.free()
adj={i:set() for i in range(len(iv))}
for tri in it:
    for i in tri:
        adj[i].update(j for j in tri if j!=i)
dv={(i,j):(iv[i]*2/3+iv[j]/3).normalized() for i in adj for j in adj[i]}
polys=[]
for i in range(len(iv)):
    n=iv[i];ref=next(iter(adj[i]));u=(iv[ref]-n*iv[ref].dot(n)).normalized();v=n.cross(u)
    ids=sorted(adj[i],key=lambda j:math.atan2(dv[i,j].dot(v),dv[i,j].dot(u)))
    polys.append([dv[i,j] for j in ids])
for a,b,c in it:polys.append([dv[a,b],dv[b,a],dv[b,c],dv[c,b],dv[c,a],dv[a,c]])
BALL_Z=1.83
verts=[];faces=[]
steps=18
# Rotate panel pattern so a clean pentagon and the fine chased borders read on
# the hero view. The seams have a shallow bevel, rather than thick black ink.
rotation=Matrix.Rotation(.23,3,'Z') @ Matrix.Rotation(.19,3,'Y')
for poly in polys:
    center=sum(poly,Vector()).normalized()
    poly=[(p*.996+center*.004).normalized() for p in poly]
    for k in range(len(poly)):
        a=center;b=poly[k];c=poly[(k+1)%len(poly)];ids={}
        for i in range(steps+1):
            for j in range(steps+1-i):
                edge=(steps-i-j)/steps
                direction=(a*edge+b*i/steps+c*j/steps).normalized()
                # Tiny hammered irregularity and softened panel edges.
                radius=1-.0025*math.exp(-edge*75)+.00020*math.sin(direction.x*91)*math.sin(direction.y*67+direction.z*83)
                ids[i,j]=len(verts)
                verts.append(tuple(rotation@(direction*radius)+Vector((0,0,BALL_Z))))
        for i in range(steps):
            for j in range(steps-i):
                tris=[[ids[i,j],ids[i+1,j],ids[i,j+1]]]
                if j<steps-i-1:tris.append([ids[i+1,j],ids[i+1,j+1],ids[i,j+1]])
                for f in tris:
                    v0,v1,v2=[Vector(verts[x]) for x in f]
                    if (v1-v0).cross(v2-v0).dot(rotation@center)<0:f.reverse()
                    faces.append(f)
ball=mesh('Gold ball / 32 softly chased panels',verts,faces,gold,True,True)
# Merge duplicate radial fan vertices to eliminate visible triangular shading.
bm=bmesh.new();bm.from_mesh(ball.data);bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.00001);bm.to_mesh(ball.data);bm.free()
bpy.ops.mesh.primitive_uv_sphere_add(segments=128,ring_count=64,radius=.9945,location=(0,0,BALL_Z))
shell=move(bpy.context.object,trophy);shell.name='Recessed gold seam bed';shell.parent=root;shell.data.materials.append(seam)
for f in shell.data.polygons:f.use_smooth=True

# Dense, irregular ore body. Flat crystals sit within it, not a necklace of
# large low-poly stones; the overall support remains a natural asymmetric rock.
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=5,radius=1,location=(0,0,.41))
stone=move(bpy.context.object,trophy);stone.name='Natural pyrite matrix';stone.parent=root
stone.data.materials.append(matrix_mat)
for v in stone.data.vertices:
    q=v.co.copy().normalized()
    n=noise_vector(q*4.3,noise_basis='PERLIN_ORIGINAL')
    radial=1+.12*n.x+.065*math.sin(q.x*8+q.y*5)*math.cos(q.z*7)
    v.co=Vector((q.x*.92*radial,q.y*.73*radial,max(-.35,q.z*.47*radial)))
for f in stone.data.polygons:f.use_smooth=False

# Pyrite naturally forms cubes. Multiple size scales and shallow irregular
# offsets produce genuine little glints without a faceted-game-rock silhouette.
crystal_verts=[];crystal_faces=[];crystal_material=[]
def cube_crystal(center,size,rotation,mi):
    # Truncated cube: 8 small bevel triangles plus 6 broad square faces.
    s=size*.5;b=s*.085
    coords=[]
    for axis in range(3):
        for sign in [-1,1]:
            for a,c in [(-1,-1),(1,-1),(1,1),(-1,1)]:
                q=[0.,0.,0.];q[axis]=sign*s;q[(axis+1)%3]=a*(s-b);q[(axis+2)%3]=c*(s-b)
                coords.append(Vector(q))
    # Convex hull supplies clean bevels, preserving broad mineral cleavage faces.
    bm=bmesh.new()
    for p in coords:bm.verts.new(p)
    bmesh.ops.convex_hull(bm,input=list(bm.verts),use_existing_faces=False)
    bm.verts.ensure_lookup_table();bm.faces.ensure_lookup_table();start=len(crystal_verts)
    for p in bm.verts:crystal_verts.append(tuple(rotation@p.co+center))
    for f in bm.faces:
        crystal_faces.append(tuple(start+v.index for v in f.verts));crystal_material.append(mi)
    bm.free()
for i in range(2100):
    angle=random.uniform(0,math.tau);z=random.uniform(-.64,1)
    rr=math.sqrt(max(0,1-z*z))
    q=Vector((rr*math.cos(angle),rr*math.sin(angle),z))
    n=noise_vector(q*4.3,noise_basis='PERLIN_ORIGINAL')
    radial=1+.12*n.x+.065*math.sin(q.x*8+q.y*5)*math.cos(q.z*7)
    loc=Vector((q.x*.92*radial,q.y*.73*radial,.41+q.z*.47*radial))
    size=random.uniform(.025,.079) if i<1900 else random.uniform(.08,.135)
    # Avoid flat broad roof; clusters carry the ball but never intersect far up.
    if loc.z>.79:size*=.65
    rot=Matrix.Rotation(random.uniform(-.6,.6),3,'X')@Matrix.Rotation(random.uniform(-.6,.6),3,'Y')@Matrix.Rotation(random.uniform(0,math.tau),3,'Z')
    cube_crystal(loc,size,rot,random.randrange(len(base_mats)))
crystals=mesh('Pyrite / 2100 bevelled mineral crystals',crystal_verts,crystal_faces,base_mats[0])
for mat in base_mats[1:]:crystals.data.materials.append(mat)
for f,mi in zip(crystals.data.polygons,crystal_material):f.material_index=mi

# Thin brass plate is smaller than the natural stone, avoiding a cartoon podium.
bpy.ops.mesh.primitive_cylinder_add(vertices=128,radius=.72,depth=.045,location=(0,0,.055))
foot=move(bpy.context.object,trophy);foot.name='Thin gilt brass support';foot.parent=root;foot.scale.y=.86
foot.data.materials.append(footmat)
bev=foot.modifiers.new('Minute rounded metal rim','BEVEL');bev.width=.012;bev.segments=3
for f in foot.data.polygons:f.use_smooth=True

# Join mineral objects by material to keep WebGL draw calls bounded.
for ob in trophy.objects:ob.select_set(False)
stone.select_set(True);crystals.select_set(True);bpy.context.view_layer.objects.active=crystals
bpy.ops.object.join()
root['crystal_count']=2100

def aim(obj,target):obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
def area(name,loc,power,size,size_y,color):
    d=bpy.data.lights.new(name,'AREA');d.energy=power;d.shape='RECTANGLE';d.size=size;d.size_y=size_y;d.color=color
    ob=bpy.data.objects.new(name,d);studio.objects.link(ob);ob.location=loc;aim(ob,(0,0,1.5));return ob
area('Key / tall softbox',(3,-4,5),700,2.3,4.0,(1,.96,.88))
area('Rim / narrow strip',(-3,1,3.5),800,1.1,3.7,(1,.98,.92))
area('Fill / cool card',(-3,-2,3),450,2.0,3.0,(.72,.83,1))
area('Top / white card',(0,0,6),500,2,2,(1,1,1))
camera_data=bpy.data.cameras.new('Product camera');camera=bpy.data.objects.new('Product camera',camera_data);studio.objects.link(camera)
camera.location=(3.6,-6,3.0);aim(camera,(0,0,1.42));camera_data.type='ORTHO';camera_data.ortho_scale=3.65;scene.camera=camera

bpy.ops.object.select_all(action='DESELECT')
for ob in trophy.objects:ob.select_set(True)
bpy.context.view_layer.objects.active=ball
glb=OUT/'trophy-refined.glb'
bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',use_selection=True,export_animations=False,export_extras=True,export_yup=True,export_apply=True)
scene.render.filepath=str(OUT/'trophy-refined-preview.png')
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'trophy-refined.blend'))
bpy.ops.render.render(write_still=True)
triangles=0
for ob in trophy.objects:
    if ob.type=='MESH':
        evaluated=ob.evaluated_get(bpy.context.evaluated_depsgraph_get());data=evaluated.to_mesh();data.calc_loop_triangles();triangles+=len(data.loop_triangles);evaluated.to_mesh_clear()
report={'asset':'trophy-refined.glb','representation':'Independent procedural exhibition interpretation, not an official scan or exact replica','reference':'https://www.mellerio.fr/blogs/news/mellerio-realise-the-ballon-dor','panels':32,'pyriteCrystals':2100,'triangles':triangles,'bytes':glb.stat().st_size,'sha256':hashlib.sha256(glb.read_bytes()).hexdigest(),'textures':['1024px micro-normal','1024px roughness'],'coordinateSystem':'glTF Y-up','liveFilesEdited':False}
(OUT/'verification.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print(json.dumps(report))

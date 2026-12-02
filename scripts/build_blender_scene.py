"""Original procedural trophy and archive museum; Blender 5.x.
Run: blender --background --factory-startup --python scripts/build_blender_scene.py -- --render
Does not edit an existing scene. Portrait slabs are never called body scans.
"""
import bpy,bmesh,math,random,json,pathlib,sys,os
from mathutils import Vector
ROOT=pathlib.Path(__file__).resolve().parents[1]
ARCHIVE_ROOT=pathlib.Path(os.environ.get('BALLONDOR_ARCHIVE_ROOT',str(ROOT)))
ANALYSIS_ROOT=pathlib.Path(os.environ.get('BALLONDOR_ANALYSIS_ROOT',str(ROOT/'public/analysis')))
OUT=ROOT/'public/models'
for p in [OUT,ROOT/'blender',ROOT/'research']:p.mkdir(parents=True,exist_ok=True)
random.seed(1956)
scene=bpy.data.scenes.new('Ballon d Or — Memory in Motion');bpy.context.window.scene=scene
scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=32;scene.cycles.use_denoising=True
scene.world=bpy.data.worlds.new('Warm studio');scene.world.use_nodes=True
scene.world.node_tree.nodes['Background'].inputs[0].default_value=(.32,.30,.25,1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value=.5
def collection(name):
 c=bpy.data.collections.new(name);scene.collection.children.link(c);return c
TROPHY=collection('TROPHY_SOLID');TPOINT=collection('TROPHY_POINTS');ARCH=collection('ARCHITECTURE_POINTS');GALLERY=collection('PLAYER_ARCHIVE');STUDIO=collection('STUDIO')
def move(o,c):
 for old in list(o.users_collection):old.objects.unlink(o)
 c.objects.link(o);return o
def material(name,color,metallic=0,roughness=.4,bump=0):
 m=bpy.data.materials.new(name);m.use_nodes=True;p=m.node_tree.nodes.get('Principled BSDF')
 p.inputs['Base Color'].default_value=(*color,1);p.inputs['Metallic'].default_value=metallic;p.inputs['Roughness'].default_value=roughness
 if bump:
  n=m.node_tree.nodes.new('ShaderNodeTexNoise');n.inputs['Scale'].default_value=145;n.inputs['Detail'].default_value=3
  b=m.node_tree.nodes.new('ShaderNodeBump');b.inputs['Strength'].default_value=bump;b.inputs['Distance'].default_value=.012
  m.node_tree.links.new(n.outputs['Fac'],b.inputs['Height']);m.node_tree.links.new(b.outputs['Normal'],p.inputs['Normal'])
 return m
GOLD=material('Gold · brushed champagne',(.83,.48,.105),1,.255,.19)
GOLD_ALT=material('Gold · polished panels',(.95,.64,.20),1,.21,.13)
SEAM=material('Engraved seams · bronze',(.13,.068,.019),.92,.36)
PYRITE=[material('Pyrite crystal %02d'%i,(.22+i*.027,.18+i*.022,.10+i*.016),.8,.3+i*.025,.2) for i in range(8)]
DARK=material('Charcoal limestone',(.035,.032,.027),.25,.65);PAPER=material('Ivory label',(.78,.74,.65),.05,.65)
POINT_MAT=material('Amber points',(.9,.52,.12),.5,.4);ps=POINT_MAT.node_tree.nodes.get('Principled BSDF');ps.inputs['Emission Color'].default_value=(.6,.27,.055,1);ps.inputs['Emission Strength'].default_value=.3
root=bpy.data.objects.new('Trophy',None);TROPHY.objects.link(root);root['asset_type']='Original procedural exhibition interpretation';root['not_official_product_scan']=True
def mesh_obj(name,verts,faces,mat,col=TROPHY,parent=root,smooth=False):
 mesh=bpy.data.meshes.new(name);mesh.from_pydata(verts,[],faces);mesh.update();o=bpy.data.objects.new(name,mesh);col.objects.link(o);o.parent=parent
 if mat:mesh.materials.append(mat)
 if smooth:
  for p in mesh.polygons:p.use_smooth=True
 return o
def ico(name,loc,scale,mat,sub=2,col=TROPHY,parent=root):
 bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub,radius=1,location=loc);o=bpy.context.object;o.name=name;o.scale=scale;o.data.materials.append(mat);o.parent=parent;move(o,col);return o
def cylinder(name,loc,rad,depth,mat,col,parent=None):
 bpy.ops.mesh.primitive_cylinder_add(vertices=64,radius=rad,depth=depth,location=loc);o=bpy.context.object;o.name=name;o.data.materials.append(mat);o.parent=parent;move(o,col)
 b=o.modifiers.new('Soft cut edges','BEVEL');b.width=.035;b.segments=3
 for p in o.data.polygons:p.use_smooth=True
 return o
# Truncate all directed edges of an icosahedron: exactly 12 pentagons and 20 hexagons.
bm=bmesh.new();bmesh.ops.create_icosphere(bm,subdivisions=1,radius=1);bm.verts.ensure_lookup_table();bm.faces.ensure_lookup_table()
iv=[v.co.copy().normalized() for v in bm.verts];it=[[v.index for v in f.verts] for f in bm.faces];bm.free();adj={i:set() for i in range(len(iv))}
for tri in it:
 for i in tri:
  for j in tri:
   if i!=j:adj[i].add(j)
dv={(i,j):(iv[i]*2/3+iv[j]/3).normalized() for i in adj for j in adj[i]};polys=[]
for i in range(len(iv)):
 n=iv[i];ref=next(iter(adj[i]));u=(iv[ref]-n*iv[ref].dot(n)).normalized();v=n.cross(u)
 ids=sorted(adj[i],key=lambda j:math.atan2(dv[i,j].dot(v),dv[i,j].dot(u)));polys.append([dv[i,j] for j in ids])
for a,b,c in it:polys.append([dv[a,b],dv[b,a],dv[b,c],dv[c,b],dv[c,a],dv[a,c]])
ball_z=1.94;shell=ico('Recessed spherical seam shell',(0,0,ball_z),(.992,.992,.992),SEAM,5)
for p in shell.data.polygons:p.use_smooth=True
for no,poly in enumerate(polys):
 center=sum(poly,Vector()).normalized();poly=[(p*.984+center*.016).normalized() for p in poly];vv=[];ff=[];steps=10
 for k in range(len(poly)):
  a=center;b=poly[k];c=poly[(k+1)%len(poly)];indices={}
  for i in range(steps+1):
   for j in range(steps+1-i):
    direction=(a*(1-(i+j)/steps)+b*i/steps+c*j/steps).normalized();radius=1+.00055*math.sin(direction.x*177)*math.cos(direction.z*133)
    indices[i,j]=len(vv);vv.append(tuple(direction*radius+Vector((0,0,ball_z))))
  for i in range(steps):
   for j in range(steps-i):
    tris=[[indices[i,j],indices[i+1,j],indices[i,j+1]]]
    if j<steps-i-1:tris.append([indices[i+1,j],indices[i+1,j+1],indices[i,j+1]])
    for f in tris:
     v0,v1,v2=[Vector(vv[x]) for x in f]
     if (v1-v0).cross(v2-v0).dot(center)<0:f.reverse()
     ff.append(f)
 mesh_obj(('Pentagon' if no<12 else 'Hexagon')+'_%02d'%no,vv,ff,GOLD_ALT if no<12 else GOLD,smooth=True)
stone=ico('Natural pyrite matrix',(0,0,.52),(.92,.75,.59),PYRITE[4],4)
for v in stone.data.vertices:
 q=v.co.normalized();v.co*=1+.12*math.sin(q.x*9+q.y*5)*math.cos(q.z*11)+random.uniform(-.045,.045);v.co.z=max(v.co.z,-.73)
for i in range(120):
 t=random.uniform(0,math.tau);r=random.uniform(.4,.83);h=random.uniform(.2,.73);s=random.uniform(.065,.155)
 o=ico('Pyrite facet_%03d'%i,(math.cos(t)*r,math.sin(t)*r*.83,h),(s*random.uniform(.8,1.8),s,s*random.uniform(.6,1.6)),random.choice(PYRITE),1);o.rotation_euler=(random.random(),random.random(),random.random()*math.tau)
cylinder('Bronze footing',(0,0,.09),.77,.13,SEAM,TROPHY,root)
def points_mesh(name,positions,radius,mat,col,parent=None):
 verts=[];faces=[]
 for x,y,z in positions:
  n=len(verts);verts.extend([(x-radius,y-radius,z),(x+radius,y-radius,z),(x,y+radius,z),(x,y,z+radius*1.7)]);faces.extend([(n,n+1,n+2),(n,n+3,n+1),(n+1,n+3,n+2),(n+2,n+3,n)])
 return mesh_obj(name,verts,faces,mat,col,parent)
tpoints=[]
for i in range(16000):
 z=1-2*(i+.5)/16000;t=i*math.pi*(3-math.sqrt(5));r=math.sqrt(1-z*z);tpoints.append((r*math.cos(t),r*math.sin(t),z+ball_z))
for i in range(2400):
 z=random.uniform(-.7,1);t=random.uniform(0,math.tau);r=math.sqrt(1-z*z);tpoints.append((.87*r*math.cos(t),.7*r*math.sin(t),.52+.56*z))
cloud=points_mesh('Trophy_Dense_Points',tpoints,.0055,POINT_MAT,TPOINT);cloud.hide_render=True;cloud.hide_set(True)
(OUT/'trophy-points.json').write_text(json.dumps({'positions':[[round(x,5),round(z,5),round(-y,5)] for x,y,z in tpoints],'coordinateSystem':'Y-up','label':'Procedural trophy point sampling'}),encoding='utf8')
bpy.ops.object.select_all(action='DESELECT')
for o in TROPHY.objects:o.select_set(True)
bpy.context.view_layer.objects.active=shell
bpy.ops.export_scene.gltf(filepath=str(OUT/'trophy.glb'),export_format='GLB',use_selection=True,use_active_scene=True,collection=TROPHY.name,export_animations=False,export_extras=True,export_yup=True,export_apply=True)
def aim(o,target):o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
def area(name,loc,power,size,color):
 d=bpy.data.lights.new(name,'AREA');d.energy=power;d.shape='DISK';d.size=size;d.color=color;o=bpy.data.objects.new(name,d);STUDIO.objects.link(o);o.location=loc;aim(o,(0,0,1.5));return o
area('Large softbox',(3,-4,6),900,4,(1,.87,.65));area('Tall rim',(-3,2,4),1100,3,(1,.97,.88));area('Blue fill',(-4,-1,2.7),650,3,(.63,.76,1));area('Top reflection',(0,0,7),750,2,(1,.93,.8))
d=bpy.data.cameras.new('StudioCamera');cam=bpy.data.objects.new('StudioCamera',d);STUDIO.objects.link(cam);cam.location=(4.8,-7,3.9);aim(cam,(0,0,1.5));d.type='ORTHO';d.ortho_scale=4.25;scene.camera=cam
scene.render.resolution_x=1000;scene.render.resolution_y=1000;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.render.film_transparent=True;scene.render.filepath=str(OUT/'trophy-preview.png');scene.view_settings.view_transform='AgX'
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'blender/trophy.blend'))
if '--render' in sys.argv:bpy.ops.render.render(write_still=True)
def label(text,loc,size=.19,rotation=(math.pi/2,0,0)):
 d=bpy.data.curves.new('Label '+text[:24],'FONT');d.body=text;d.size=size;d.align_x='CENTER';d.extrude=.001;o=bpy.data.objects.new('Label '+text[:24],d);GALLERY.objects.link(o);o.location=loc;o.rotation_euler=rotation;d.materials.append(PAPER);return o
archive_path=ARCHIVE_ROOT/'data/archive.json'
archive=json.loads(archive_path.read_text(encoding='utf-8-sig')) if archive_path.exists() else {'players':[]};players=archive.get('players',[]);decades={i:[] for i in range(1950,2030,10)}
for player in players:
 if player.get('years'):decades[min(player['years'])//10*10].append(player)
def photo_slab(player,position,angle):
 url=player.get('portrait')
 if isinstance(url,dict):url=url.get('url')
 if not url:url=next((im.get('url') for im in player.get('images',[]) if im.get('url')),None)
 if not url:return False
 path=ARCHIVE_ROOT/'public'/url.lstrip('/')
 if not path.exists():return False
 try:
  img=bpy.data.images.load(str(path),check_existing=True);img.pack();m=material('Photograph · '+player['id'],(.8,.8,.8),0,.8);tx=m.node_tree.nodes.new('ShaderNodeTexImage');tx.image=img;p=m.node_tree.nodes.get('Principled BSDF');m.node_tree.links.new(tx.outputs['Color'],p.inputs['Base Color']);m.node_tree.links.new(tx.outputs['Color'],p.inputs['Emission Color']);p.inputs['Emission Strength'].default_value=.2
  bpy.ops.mesh.primitive_plane_add(size=2,location=position,rotation=(math.pi/2,0,angle));o=bpy.context.object;o.name='Archive photo · '+player['id'];o.scale=(.65,1,1);o.data.materials.append(m);move(o,GALLERY);o['asset_type']='2D archival photograph, not a 3D body scan';o['player_id']=player['id'];o['decade']=min(player['years'])//10*10;o['display_mode']='solid';return True
 except Exception as exc:print('Photo error',player['id'],exc);return False
analysis_path=ANALYSIS_ROOT/'index.json'
analysis=json.loads(analysis_path.read_text(encoding='utf8')) if analysis_path.exists() else {'items':{},'players':{}}
def portrait_relief(player,x,y,angle):
 asset_id=analysis.get('players',{}).get(player['id'],player['id']+'_portrait')
 record=analysis.get('items',{}).get(asset_id,{})
 url=record.get('reliefUrl')
 if not url:return False
 path=ANALYSIS_ROOT/pathlib.PurePosixPath(url).relative_to('/analysis')
 if not path.exists():return False
 bpy.ops.object.select_all(action='DESELECT')
 bpy.ops.import_scene.gltf(filepath=str(path))
 imported=list(bpy.context.selected_objects)
 anchor=bpy.data.objects.new('Relief anchor · '+player['id'],None);GALLERY.objects.link(anchor);anchor.location=(x,y,2.3);anchor.rotation_euler.z=angle
 for obj in imported:
  move(obj,GALLERY)
  if not obj.parent:obj.parent=anchor
  obj.name='Depth relief · '+player['id'];obj['asset_type']='2.5D relative-depth relief; no unseen back surface';obj['player_id']=player['id'];obj['decade']=min(player['years'])//10*10;obj['display_mode']='solid'
  obj.scale*=.8
 point_url=record.get('pointsUrl')
 if point_url:
  pp=ANALYSIS_ROOT/pathlib.PurePosixPath(point_url).relative_to('/analysis')
  if pp.exists():
   points=json.loads(pp.read_text(encoding='utf8'));pos=points['positions'];cols=points.get('colors',[])
   if pos and isinstance(pos[0],(int,float)):pos=[pos[i:i+3] for i in range(0,len(pos),3)];cols=[cols[i:i+3] for i in range(0,len(cols),3)]
   stride=max(1,len(pos)//6500);pos=pos[::stride];cols=cols[::stride]
   verts=[(.8*p[0],-.8*p[2],.8*p[1]) for p in pos]
   obj=mesh_obj('Relief points · '+player['id'],verts,[],None,GALLERY,anchor)
   color=obj.data.color_attributes.new(name='Col',type='FLOAT_COLOR',domain='POINT')
   for i,c in enumerate(cols):color.data[i].color=(*c[:3],1)
   mat=material('Point photograph · '+player['id'],(.8,.6,.3),.1,.7);sh=mat.node_tree.nodes.get('Principled BSDF');at=mat.node_tree.nodes.new('ShaderNodeAttribute');at.attribute_name='Col';mat.node_tree.links.new(at.outputs['Color'],sh.inputs['Base Color']);mat.node_tree.links.new(at.outputs['Color'],sh.inputs['Emission Color']);sh.inputs['Emission Strength'].default_value=.3;obj.data.materials.append(mat)
   group=bpy.data.node_groups.new('Dense photo points · '+player['id'],'GeometryNodeTree');group.interface.new_socket(name='Geometry',in_out='INPUT',socket_type='NodeSocketGeometry');group.interface.new_socket(name='Geometry',in_out='OUTPUT',socket_type='NodeSocketGeometry')
   gi=group.nodes.new('NodeGroupInput');go=group.nodes.new('NodeGroupOutput');mp=group.nodes.new('GeometryNodeMeshToPoints');mp.mode='VERTICES';mp.inputs['Radius'].default_value=.013;sm=group.nodes.new('GeometryNodeSetMaterial');sm.inputs['Material'].default_value=mat;group.links.new(gi.outputs['Geometry'],mp.inputs['Mesh']);group.links.new(mp.outputs['Points'],sm.inputs['Geometry']);group.links.new(sm.outputs['Geometry'],go.inputs['Geometry']);obj.modifiers.new('Dense point display','NODES').node_group=group
   obj['player_id']=player['id'];obj['decade']=min(player['years'])//10*10;obj['display_mode']='points';obj['asset_type']='2.5D photo point cloud';obj.hide_render=True;obj.hide_set(True)
 return True
layout=[]
for ring,(decade,group) in enumerate(decades.items()):
 radius=6+ring*4.3;bpy.ops.mesh.primitive_torus_add(major_segments=160,minor_segments=6,location=(0,0,.025),major_radius=radius,minor_radius=.018);o=bpy.context.object;o.name='Timeline ring %s'%decade;o.data.materials.append(PYRITE[3]);move(o,GALLERY);label(str(decade)+'s',(0,-radius-.8,.04),.55,(0,0,0))
 for index,player in enumerate(group):
  a=math.tau*index/max(1,len(group))+.15*ring;x=radius*math.cos(a);y=radius*math.sin(a)
  o=cylinder('Archive pedestal · '+player['id'],(x,y,.55),.87,1.1,DARK,GALLERY);o['player_id']=player['id'];o['decade']=decade
  relief=portrait_relief(player,x,y,a-math.pi/2);photo=False if relief else photo_slab(player,(x,y,2.15),a-math.pi/2)
  name=player.get('name',player['id']);name=name.rsplit(' ',1)[0]+'\n'+name.rsplit(' ',1)[1] if len(name)>21 and ' ' in name else name
  year_list=[str(v) for v in player.get('years',[])];years='\n'.join(' / '.join(year_list[j:j+4]) for j in range(0,len(year_list),4));kind='2.5D PHOTO RELIEF' if relief else 'ARCHIVE PHOTOGRAPH'
  o=label(name+'\n'+years+'\n'+kind,(x-.89*math.cos(a),y-.89*math.sin(a),.87),.115,(math.pi/2,0,a-math.pi/2));o['player_id']=player['id'];o['decade']=decade
  layout.append({'playerId':player['id'],'decade':decade,'position':[x,0,y],'angle':a,'representation':'depth_relief_2.5d' if relief else 'archive_photo' if photo else 'labelled_pedestal','hasPhoto':photo,'hasRelief':relief})
architect=[]
for i in range(18000):
 if i<6500:r=math.sqrt(random.random())*40;t=random.random()*math.tau;architect.append((r*math.cos(t),r*math.sin(t),-.08))
 elif i<14500:j=random.randrange(36);a=j*math.tau/36;r=38+.45*math.cos(random.random()*math.tau);architect.append((r*math.cos(a),r*math.sin(a),random.random()*9))
 else:a=random.random()*math.tau;b=random.uniform(0,math.pi/2);r=39*math.cos(b);architect.append((r*math.cos(a),r*math.sin(a),9+13*math.sin(b)))
last_year=archive.get('meta',{}).get('lastYear',max((max(p['years']) for p in players if p.get('years')),default=2025))
points_mesh('Sparse museum architecture',architect,.028,POINT_MAT,ARCH);cylinder('Central trophy dais',(0,0,-.15),2.7,.3,DARK,GALLERY);label("MEMORY IN MOTION\nBALLON D'OR / 1956—"+str(last_year),(0,-2.75,.02),.24,(0,0,0))
area('Museum ceiling softbox',(0,0,24),42000,32,(1,.87,.65));area('Museum cool fill',(28,-18,18),18000,22,(.66,.78,1))
cam.location=(37,-48,36);aim(cam,(0,0,0));d.type='PERSP';d.lens=32;scene.render.resolution_x=1600;scene.render.resolution_y=1000;scene.render.film_transparent=False
scene.world.node_tree.nodes['Background'].inputs[0].default_value=(.012,.01,.007,1);scene.world.node_tree.nodes['Background'].inputs[1].default_value=.3
scene['representation_note']='Original trophy study. Player exhibits are model-inferred 2.5D photo reliefs, not full-body scans.';scene['bridge_url']='http://127.0.0.1:8765/api/stage';scene['presentation_language']='English';scene['archive_range']='1956–'+str(last_year)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'blender/ballon-dor-museum.blend'))
if '--render-museum' in sys.argv:
 scene.render.resolution_x=1400;scene.render.resolution_y=900;scene.cycles.samples=32;scene.render.filepath=str(OUT/'museum-preview.png');bpy.ops.render.render(write_still=True)
(OUT/'museum-layout.json').write_text(json.dumps({'players':layout,'decades':list(decades),'coordinateSystem':'Y-up','radius':40,'trophy':'/models/trophy.glb'},ensure_ascii=False,indent=2),encoding='utf8')
status={'blenderVersion':bpy.app.version_string,'builtWith':'Blender Python','trophyGLB':'/models/trophy.glb','trophyPanels':32,'trophyPointCount':len(tpoints),'architecturePointCount':len(architect),'playerExhibits':len(layout),'reliefExhibits':sum(p['hasRelief'] for p in layout),'playerRepresentation':'Depth-inferred 2.5D photograph reliefs, not full-body scans','mcpConnection':'not_yet_verified','files':['blender/trophy.blend','blender/ballon-dor-museum.blend','public/models/trophy.glb','public/models/trophy-points.json']}
(ROOT/'research/blender-status.json').write_text(json.dumps(status,ensure_ascii=False,indent=2),encoding='utf8');print('BALLON_DOR_BUILD_COMPLETE',json.dumps(status))

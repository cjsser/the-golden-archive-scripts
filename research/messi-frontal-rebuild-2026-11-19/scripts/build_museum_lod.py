import bpy,sys,json,math,time
from pathlib import Path
from mathutils import Vector,kdtree
sys.path.insert(0,str(Path(__file__).parent))
from glb_tools import *
ROOT=Path('D:/codingclassfinal/ballondor/public'); STAGE=Path(__file__).parent.parent/'public'
OUT=STAGE/'motion/museum-v3'; OUT.mkdir(parents=True,exist_ok=True)
report=[]
ids=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sorted(p.name for p in (ROOT/'motion/neutral-v2').iterdir() if p.is_dir() and p.name!='lionel-messi')
for pid in ids:
 source=(STAGE/'motion/neutral-v2'/pid) if (STAGE/'motion/neutral-v2'/pid/'rig.json').exists() else ROOT/'motion/neutral-v2'/pid
 dest=OUT/pid; dest.mkdir(exist_ok=True)
 if (dest/'rig.json').exists():continue
 spec=json.loads((source/'rig.json').read_text()); doc,blob=read_glb(source/'neutral.glb'); original=primitives(doc)
 sources=[]
 for prim,weight in zip(original,spec['meshWeights']):
  pos=accessor(doc,blob,prim['attributes']['POSITION']).copy(); raw=(source/Path(weight['url']).name).read_bytes(); count=weight['count']
  indices=np.frombuffer(raw,dtype='u1',count=count*4).reshape(-1,4); weights=np.frombuffer(raw,dtype='<f4',count=count*4,offset=weight['indexBytes']).reshape(-1,4)
  tree=kdtree.KDTree(len(pos))
  for i,p in enumerate(pos):tree.insert(p,i)
  tree.balance();sources.append((tree,indices,weights))
 bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
 bpy.data.orphans_purge(do_recursive=True)
 bpy.ops.import_scene.gltf(filepath=str(source/'neutral.glb'))
 meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']; total=sum(len(o.data.polygons) for o in meshes)
 for o in meshes:
  bpy.context.view_layer.objects.active=o
  if len(o.data.polygons)>400:
   mod=o.modifiers.new('Museum silhouette detail','DECIMATE'); mod.ratio=min(1,24000/total); mod.use_collapse_triangulate=True
   bpy.ops.object.modifier_apply(modifier=mod.name)
 for image in bpy.data.images:
  if image.size[0]>1024 or image.size[1]>1024:
   ratio=1024/max(image.size); image.scale(max(1,round(image.size[0]*ratio)),max(1,round(image.size[1]*ratio)))
 bpy.ops.export_scene.gltf(filepath=str(dest/'neutral.glb'),export_format='GLB',export_animations=False,export_image_format='JPEG',export_jpeg_quality=88,export_yup=True)
 outdoc,outblob=read_glb(dest/'neutral.glb'); weightspec=[]; outcount=0
 # Match each exported primitive geometrically: Blender may reorder meshes.
 for i,prim in enumerate(primitives(outdoc)):
  pos=accessor(outdoc,outblob,prim['attributes']['POSITION']); outcount+=len(pos)
  probes=pos[np.linspace(0,len(pos)-1,min(16,len(pos)),dtype=int)]
  source_i=min(range(len(sources)),key=lambda j:sum(sources[j][0].find(p)[2] for p in probes))
  tree,si,sw=sources[source_i]; oi=np.zeros((len(pos),4),dtype='u1'); ow=np.zeros((len(pos),4),dtype='<f4')
  for k,p in enumerate(pos):
   neighbors=tree.find_n(p,4); score={}
   if neighbors[0][2]<1e-6: neighbors=neighbors[:1]
   for _,j,d in neighbors:
    w=1/max(d*d,1e-12)
    for joint,influence in zip(si[j],sw[j]):score[int(joint)]=score.get(int(joint),0)+w*float(influence)
   top=sorted(score.items(),key=lambda x:-x[1])[:4]; mass=sum(w for _,w in top)
   for c,(joint,w) in enumerate(top):oi[k,c]=joint;ow[k,c]=w/mass
  name=f'mesh-weights-{i}.bin'; (dest/name).write_bytes(oi.tobytes()+ow.tobytes()); weightspec.append({'url':f'/motion/museum-v3/{pid}/{name}','count':len(pos),'indexBytes':oi.nbytes})
 spec['neutralUrl']=f'/motion/museum-v3/{pid}/neutral.glb';spec['meshWeights']=weightspec;spec['museumLOD']=True
 # Museum particles retain a deterministic evenly distributed subset and weights.
 points=json.loads((source/'points.json').read_text()); n=len(points['positions'])//3; select=np.linspace(0,n-1,min(9000,n),dtype=int)
 data={k:(np.asarray(v).reshape(n,-1)[select].reshape(-1).tolist() if isinstance(v,list) and len(v)%n==0 else v) for k,v in points.items()}
 (dest/'points.json').write_text(json.dumps(data,separators=(',',':')))
 pw=spec['pointWeights']; raw=(source/Path(pw['url']).name).read_bytes(); pi=np.frombuffer(raw,dtype='u1',count=n*4).reshape(-1,4)[select]; pv=np.frombuffer(raw,dtype='<f4',count=n*4,offset=pw['indexBytes']).reshape(-1,4)[select]
 (dest/'point-weights.bin').write_bytes(pi.tobytes()+pv.tobytes());spec['pointWeights']={'url':f'/motion/museum-v3/{pid}/point-weights.bin','count':len(select),'indexBytes':pi.nbytes};spec['colorPointsUrl']=f'/motion/museum-v3/{pid}/points.json'
 (dest/'rig.json').write_text(json.dumps(spec,separators=(',',':')))
 row={'id':pid,'originalTriangles':total,'triangles':sum(len(o.data.polygons) for o in meshes),'vertices':outcount,'beforeBytes':(source/'neutral.glb').stat().st_size,'afterBytes':(dest/'neutral.glb').stat().st_size};report.append(row)
 print('LOD_COMPLETE',json.dumps(row),flush=True);(OUT/'build-report.json').write_text(json.dumps(report,indent=2))

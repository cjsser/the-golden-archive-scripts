"""Extract only visually verified source footballs; preserve original UV/material payloads."""
from pathlib import Path
import json,struct,hashlib,copy,sys
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
ROOT=Path(r'D:\codingclassfinal\ballondor\public');WORK=Path(__file__).resolve().parent
BALL_PLAYERS=set('hristo-stoichkov,rivaldo,ronaldinho,zinedine-zidane,alfredo-di-stefano,omar-sivori,raymond-kopa,josef-masopust,eusebio,florian-albert,gianni-rivera,gerd-muller,franz-beckenbauer,karl-heinz-rummenigge,igor-belanov,matthias-sammer,ronaldo,andriy-shevchenko,luka-modric,rodri,harry-kane'.split(','))
DT={5126:'<f4',5125:'<u4',5123:'<u2',5122:'<i2',5121:'u1',5120:'i1'};DIM={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def load(path):
 data=path.read_bytes();n=struct.unpack_from('<I',data,12)[0];doc=json.loads(data[20:20+n]);binary=data[28+n:]
 def accessor(i):
  a=doc['accessors'][i];b=doc['bufferViews'][a['bufferView']];dt=np.dtype(DT[a['componentType']]);d=DIM[a['type']]
  return np.ndarray((a['count'],d),dtype=dt,buffer=binary,offset=b.get('byteOffset',0)+a.get('byteOffset',0),strides=(b.get('byteStride',d*dt.itemsize),dt.itemsize)).copy()
 return doc,binary,accessor

def export_ball(doc,binary,accessor,primitive,faces,center,path):
 used=np.unique(faces);remap=np.full(doc['accessors'][primitive['attributes']['POSITION']]['count'],-1);remap[used]=np.arange(len(used));buffers=[];views=[];accessors=[];offset=0
 def append(data,target=None):
  nonlocal offset
  padding=(-offset)%4
  if padding:buffers.append(b'\0'*padding);offset+=padding
  view={'buffer':0,'byteOffset':offset,'byteLength':len(data)}
  if target:view['target']=target
  i=len(views);views.append(view);buffers.append(data);offset+=len(data);return i
 attrs={}
 for attr,ai in primitive['attributes'].items():
  old=doc['accessors'][ai];arr=accessor(ai)[used]
  if attr=='POSITION':arr=(arr-center).astype('<f4')
  a={k:old[k]for k in ['componentType','type','normalized']if k in old};a.update({'bufferView':append(arr.tobytes(),34962),'count':len(arr)})
  if attr=='POSITION':a['min']=arr.min(0).tolist();a['max']=arr.max(0).tolist()
  attrs[attr]=len(accessors);accessors.append(a)
 indices=remap[faces].astype('<u4');ii=len(accessors);accessors.append({'bufferView':append(indices.tobytes(),34963),'componentType':5125,'count':indices.size,'type':'SCALAR'})
 images=[]
 for im in doc.get('images',[]):
  img=copy.deepcopy(im);bv=doc['bufferViews'][im['bufferView']];data=binary[bv.get('byteOffset',0):bv.get('byteOffset',0)+bv['byteLength']];img['bufferView']=append(data);images.append(img)
 new={'asset':{'version':'2.0','generator':'Golden Archive source football extraction; original UVs and textures retained'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0,'name':'Original source football'}],'meshes':[{'primitives':[{'attributes':attrs,'indices':ii,'material':primitive.get('material',0)}]}],'materials':copy.deepcopy(doc.get('materials',[])),'textures':copy.deepcopy(doc.get('textures',[])),'samplers':copy.deepcopy(doc.get('samplers',[])),'images':images,'accessors':accessors,'bufferViews':views,'buffers':[{'byteLength':offset}]}
 for key in ['extensionsUsed','extensionsRequired']:
  if key in doc:new[key]=doc[key]
 j=json.dumps(new,separators=(',',':')).encode();j+=b' '*((-len(j))%4);b=b''.join(buffers);b+=b'\0'*((-len(b))%4);path.write_bytes(struct.pack('<III',0x46546c67,2,12+8+len(j)+8+len(b))+struct.pack('<II',len(j),0x4e4f534a)+j+struct.pack('<II',len(b),0x004e4942)+b)
 return {'vertices':len(used),'triangles':len(faces),'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'sourceVertexIds':used}

def nearest_faces(points,v,f):
 tri=v[f];tree=cKDTree(tri.mean(1));ids=[];distances=[]
 for begin in range(0,len(points),2048):
  q=points[begin:begin+2048];_,candidates=tree.query(q,k=min(24,len(f)));t=tri[candidates];a,b,c=t[:,:,0],t[:,:,1],t[:,:,2];ab=b-a;ac=c-a;ap=q[:,None]-a;d00=(ab*ab).sum(2);d01=(ab*ac).sum(2);d11=(ac*ac).sum(2);d20=(ap*ab).sum(2);d21=(ap*ac).sum(2);den=np.maximum(d00*d11-d01*d01,1e-20);vb=(d11*d20-d01*d21)/den;vc=(d00*d21-d01*d20)/den;va=1-vb-vc;point=va[:,:,None]*a+vb[:,:,None]*b+vc[:,:,None]*c;best=np.where((va>=0)&(vb>=0)&(vc>=0),((point-q[:,None])**2).sum(2),np.inf)
  for ia,ib in [(0,1),(1,2),(2,0)]:
   edge=t[:,:,ib]-t[:,:,ia];u=np.clip(((q[:,None]-t[:,:,ia])*edge).sum(2)/np.maximum((edge*edge).sum(2),1e-20),0,1);point=t[:,:,ia]+u[:,:,None]*edge;best=np.minimum(best,((point-q[:,None])**2).sum(2))
  chosen=best.argmin(1);rows=np.arange(len(q));ids.extend(candidates[rows,chosen].tolist());distances.extend(np.sqrt(best[rows,chosen]).tolist())
 return np.array(ids),np.array(distances)

def sphere_fit(v):
 q=np.linalg.lstsq(np.c_[2*v,np.ones(len(v))],(v*v).sum(1),rcond=None)[0];c=q[:3];r=np.sqrt(q[3]+c@c);return c,float(r)

def main():
 items=json.loads((ROOT/'models/sculptures/index.json').read_text())['items'];rigs=json.loads((ROOT/'motion/rigs-anatomy-v3/index.json').read_text())['items'];output={}
 for name,item in items.items():
  path=ROOT/item['texturedMuseumUrl'].lstrip('/');doc,binary,acc=load(path);pr=doc['meshes'][0]['primitives'][0];v=acc(pr['attributes']['POSITION']).astype(float);f=acc(pr['indices']).reshape(-1,3);entry={'playerId':name,'hasSourceBall':name in BALL_PLAYERS,'sourceModelUrl':item['texturedMuseumUrl'],'sourceModelSHA256':hashlib.sha256(path.read_bytes()).hexdigest(),'pointSourceUrl':item['colorPointsUrl'],'review':'All48 original textured source meshes visually reviewed in front, side, oblique and rear views; actual footballs only.'}
  if name not in BALL_PLAYERS:
   entry['reason']='No football exists in this source sculpture; detached boot/body fragments are not footballs.';output[name]=entry;continue
  unique,first,inverse=np.unique(np.round(v,5),axis=0,return_index=True,return_inverse=True);wf=inverse[f];edges=np.concatenate((wf[:,[0,1]],wf[:,[1,2]],wf[:,[2,0]]));graph=coo_matrix((np.ones(len(edges)*2),(np.r_[edges[:,0],edges[:,1]],np.r_[edges[:,1],edges[:,0]])),shape=(len(first),len(first))).tocsr();count,labels=connected_components(graph,directed=False);sizes=np.bincount(labels);main_component=sizes.argmax();component_ids=[]
  if name=='ronaldo':
   fit=json.loads((WORK/'ronaldo-sphere-fit.json').read_text());center=np.array(fit['center']);radius=fit['radius'];radial=np.linalg.norm(v-center,axis=1);centroids=v[f].mean(1);face_mask=(np.linalg.norm(centroids-center,axis=1)<radius+.009)&(v[f].max(1)[:,1]<center[1]+radius+.015);method='Fused boot-ball source: visually reviewed sphere-surface segmentation; faces partitioned, not dragged through shared foot vertices.'
  else:
   candidates=[]
   for ci,sz in enumerate(sizes):
    if ci==main_component or sz<100:continue
    pp=v[first[labels==ci]];dims=pp.max(0)-pp.min(0)
    if max(dims)<.65 and min(dims)>.20 and max(dims)/min(dims)<1.65:candidates.append(ci)
   assert len(candidates)==1,(name,candidates)
   component_ids=candidates;vertex_ball=np.isin(labels[inverse],component_ids);face_mask=vertex_ball[f].all(1);assert not np.any(vertex_ball[f].any(1)&~face_mask);center,radius=sphere_fit(v[np.unique(f[face_mask])]);method='Visually verified isolated football connected component; original texture and all component triangles retained.'
  ball_faces=f[face_mask];body_faces=f[~face_mask];ball_vertices=np.unique(ball_faces);body_vertices=np.unique(body_faces);shared=np.intersect1d(ball_vertices,body_vertices);vertex_mask=np.zeros(len(v),dtype='uint8');vertex_mask[ball_vertices]=1
  ball_dir=WORK/name;ball_dir.mkdir(exist_ok=True);vertex_mask.tofile(ball_dir/'mesh-vertex-mask.u8');face_mask.astype('uint8').tofile(ball_dir/'mesh-face-mask.u8');ball_faces.astype('<u4').tofile(ball_dir/'ball-indices.u32');body_faces.astype('<u4').tofile(ball_dir/'body-indices.u32');ball_vertices.astype('<u4').tofile(ball_dir/'ball-source-vertices.u32')
  raw=json.loads((ROOT/item['colorPointsUrl'].lstrip('/')).read_text());points=np.array(raw['positions']).reshape(-1,3);closest,error=nearest_faces(points,v,f);pm=face_mask[closest].astype('uint8');pm.tofile(ball_dir/'point-mask.u8');np.flatnonzero(pm).astype('<u4').tofile(ball_dir/'ball-point-indices.u32');ext=export_ball(doc,binary,acc,pr,ball_faces,center,ball_dir/'ball.glb');ext.pop('sourceVertexIds')
  j=np.array(rigs[name]['positions']);tips=np.array(rigs[name]['tips']);dist=[]
  for foot in [15,18]:
   a=j[foot];b=tips[foot];u=np.clip((center-a)@(b-a)/max((b-a)@(b-a),1e-12),0,1);dist.append(float(np.linalg.norm(center-(a+u*(b-a)))-radius))
  entry.update({'center':center.tolist(),'radius':radius,'radiusMax':float(np.linalg.norm(v[ball_vertices]-center,axis=1).max()),'bounds':{'min':v[ball_vertices].min(0).tolist(),'max':v[ball_vertices].max(0).tolist()},'primitive':0,'meshVertexCount':len(v),'meshTriangleCount':len(f),'ballVertexCount':len(ball_vertices),'ballTriangleCount':len(ball_faces),'bodyTriangleCount':len(body_faces),'sharedBoundaryVertexCount':len(shared),'sharedBoundaryVertexIds':shared.tolist(),'connectedComponents':component_ids,'method':method,'pointCount':len(points),'ballPointCount':int(pm.sum()),'pointAssignmentDistanceP99':float(np.quantile(error,.99)),'pointMaskMethod':'Nearest original source triangle; particle identity matches the body/ball face partition.','suggestedContactBone':[15,18][int(np.argmin(dist))],'footSurfaceDistance':{'leftFoot':dist[0],'rightFoot':dist[1]},'coordinateSpace':'Original source model coordinates, before gallery normalization. Extracted ball GLB is centered at zero; set object position to center above.','assets':{'ballGLB':f'{name}/ball.glb','vertexMask':f'{name}/mesh-vertex-mask.u8','faceMask':f'{name}/mesh-face-mask.u8','ballIndices':f'{name}/ball-indices.u32','bodyIndices':f'{name}/body-indices.u32','ballSourceVertices':f'{name}/ball-source-vertices.u32','pointMask':f'{name}/point-mask.u8','ballPointIndices':f'{name}/ball-point-indices.u32'},'extractedBall':ext,'status':'candidate; awaiting isolated-object visual review'})
  output[name]=entry;print(name,'ball',len(ball_vertices),'faces',len(ball_faces),'shared',len(shared),'points',int(pm.sum()),flush=True)
 (WORK/'index.json').write_text(json.dumps({'schemaVersion':1,'sourceSculpturesReviewed':48,'sourceBalls':len(BALL_PLAYERS),'items':output},indent=2))
if __name__=='__main__':main()

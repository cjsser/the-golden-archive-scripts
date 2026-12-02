"""Close only the previously hidden fused boot/football contact on Ronaldo."""
from pathlib import Path
import json,struct,io,copy,hashlib
import numpy as np
from PIL import Image
from build_ball_assets import ROOT,WORK,load

def write_glb(doc,binary,path):
 doc['buffers']=[{'byteLength':len(binary)}];j=json.dumps(doc,separators=(',',':')).encode();j+=b' '*((-len(j))%4);b=binary+b'\0'*((-len(binary))%4);path.write_bytes(struct.pack('<III',0x46546c67,2,12+8+len(j)+8+len(b))+struct.pack('<II',len(j),0x4e4f534a)+j+struct.pack('<II',len(b),0x004e4942)+b)

def add_mesh(doc,binary,vertices,normals,colors,faces,name):
 buffer=bytearray(binary);attrs={}
 def attr(array,typ,component=5126,target=34962):
  buffer.extend(b'\0'*((-len(buffer))%4));view=len(doc['bufferViews']);doc['bufferViews'].append({'buffer':0,'byteOffset':len(buffer),'byteLength':array.nbytes,'target':target});buffer.extend(array.tobytes());ai=len(doc['accessors']);a={'bufferView':view,'componentType':component,'count':len(array),'type':typ}
  if typ=='VEC3' and array is vertices:a['min']=array.min(0).tolist();a['max']=array.max(0).tolist()
  doc['accessors'].append(a);return ai
 attrs['POSITION']=attr(vertices,'VEC3');attrs['NORMAL']=attr(normals,'VEC3');attrs['COLOR_0']=attr(colors,'VEC4');ii=attr(faces.reshape(-1).astype('<u4'),'SCALAR',5125,34963);mi=len(doc['materials']);doc['materials'].append({'name':name,'pbrMetallicRoughness':{'baseColorFactor':[1,1,1,1],'metallicFactor':0,'roughnessFactor':.82},'doubleSided':False});doc['meshes'][0]['primitives'].append({'attributes':attrs,'indices':ii,'material':mi});return bytes(buffer)

index=json.loads((WORK/'index.json').read_text());r=index['items']['ronaldo'];doc,binary,acc=load(ROOT/r['sourceModelUrl'].lstrip('/'));pr=doc['meshes'][0]['primitives'][0];v=acc(pr['attributes']['POSITION']).astype(float);f=acc(pr['indices']).reshape(-1,3);uv=acc(pr['attributes']['TEXCOORD_0']);n=acc(pr['attributes']['NORMAL']).astype(float);mask=np.fromfile(WORK/r['assets']['faceMask'],dtype='u1').astype(bool);center=np.array(r['center']);radius=r['radius'];un,first,inv=np.unique(np.round(v,5),axis=0,return_index=True,return_inverse=True);wf=inv[f]
mi=doc['materials'][pr.get('material',0)]['pbrMetallicRoughness']['baseColorTexture']['index'];im=doc['images'][doc['textures'][mi]['source']];bv=doc['bufferViews'][im['bufferView']];tex=np.array(Image.open(io.BytesIO(binary[bv.get('byteOffset',0):bv.get('byteOffset',0)+bv['byteLength']])).convert('RGB'))/255;rgb=tex[np.clip((uv[:,1]*tex.shape[0]).astype(int),0,tex.shape[0]-1),np.clip((uv[:,0]*tex.shape[1]).astype(int),0,tex.shape[1]-1)];linear=np.where(rgb<=.04045,rgb/12.92,((rgb+.055)/1.055)**2.4)
allcaps={}
for part_name,partmask in [('ball',mask),('boot',~mask)]:
 pf=f[partmask];we=inv[pf];edges=np.concatenate((we[:,[0,1]],we[:,[1,2]],we[:,[2,0]]));oe=np.concatenate((pf[:,[0,1]],pf[:,[1,2]],pf[:,[2,0]]));key=np.sort(edges,axis=1);uniq,ids,counts=np.unique(key,axis=0,return_index=True,return_counts=True);chosen=ids[counts==1];boundary=edges[chosen];origedges=oe[chosen]
 # Only edges shared with the other partition are the new extraction seam.
 other=set(inv[np.unique(f[~partmask])].tolist());keep=np.array([a in other and b in other for a,b in boundary]);boundary=boundary[keep];origedges=origedges[keep];adj={}
 for a,b in boundary:adj.setdefault(int(a),[]).append(int(b));adj.setdefault(int(b),[]).append(int(a))
 remaining=set(adj);loops=[]
 while remaining:
  start=next(iter(remaining));loop=[start];previous=-1;current=start
  while True:
   choices=[x for x in adj[current] if x!=previous]
   if not choices:break
   nxt=choices[0]
   if nxt==start:break
   if nxt in loop:break
   loop.append(nxt);previous,current=current,nxt
  remaining-=set(loop)
  if len(loop)>=3:loops.append(loop)
 vertices=[];normals=[];colors=[];faces=[]
 for loop in loops:
  coords=v[first[loop]];base=len(vertices);mean=coords.mean(0);normal=np.cross(coords-np.roll(coords,1,axis=0),coords-np.roll(coords,-1,axis=0)).sum(0);normal/=max(np.linalg.norm(normal),1e-12)
  if part_name=='ball':middle=center+radius*(mean-center)/np.linalg.norm(mean-center)
  else:middle=mean
  # Match seam colors on the relevant side; fill only the hidden contact.
  samples=[]
  for wid in loop:
   found=origedges[boundary[:,0]==wid,0]
   if not len(found):found=origedges[boundary[:,1]==wid,1]
   samples.append(linear[int(found[0])])
  samples=np.array(samples);middle_color=np.quantile(samples,.72 if part_name=='ball'else .45,axis=0)
  vertices.extend(coords.tolist());vertices.append(middle.tolist());colors.extend(np.c_[samples,np.ones(len(samples))].tolist());colors.append([*middle_color,1])
  if part_name=='ball':nn=coords-center;nn/=np.linalg.norm(nn,axis=1,keepdims=True);midn=(middle-center)/np.linalg.norm(middle-center)
  else:
   nn=n[first[loop]];nn/=np.maximum(np.linalg.norm(nn,axis=1,keepdims=True),1e-12);midn=nn.mean(0);midn/=np.linalg.norm(midn)
  normals.extend(nn.tolist());normals.append(midn.tolist());loopmap={wid:base+i for i,wid in enumerate(loop)}
  for a,b in boundary:
   if a in loopmap and b in loopmap:faces.append([loopmap[int(b)],loopmap[int(a)],base+len(loop)])
 allcaps[part_name]={'v':np.array(vertices,dtype='<f4'),'n':np.array(normals,dtype='<f4'),'c':np.array(colors,dtype='<f4'),'f':np.array(faces,dtype='<u4'),'loops':len(loops)}
 print(part_name,'loops',len(loops),'vertices',len(vertices),'faces',len(faces))
ball=allcaps['ball'];bd,bb,_=load(WORK/r['assets']['ballGLB']);ball['v']=(ball['v']-center).astype('<f4');bb=add_mesh(bd,bb,ball['v'],ball['n'],ball['c'],ball['f'],'Inferred hidden ball-contact closure');write_glb(bd,bb,WORK/r['assets']['ballGLB'])
boot=allcaps['boot'];bootcenter=boot['v'].mean(0);boot['v']=(boot['v']-bootcenter).astype('<f4');dd={'asset':{'version':'2.0','generator':'Hidden boot contact closure after source ball separation'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0,'name':'Ronaldo boot contact closure'}],'meshes':[{'primitives':[]}],'materials':[],'accessors':[],'bufferViews':[]};bb=add_mesh(dd,b'',boot['v'],boot['n'],boot['c'],boot['f'],'Original-contact boundary color closure');patch=WORK/'ronaldo/boot-contact-cap.glb';write_glb(dd,bb,patch)
r['bodyClosure']={'url':'ronaldo/boot-contact-cap.glb','center':bootcenter.tolist(),'rigidBone':18,'vertexCount':len(boot['v']),'triangleCount':len(boot['f']),'reason':'Small inferred patch closes the previously hidden boot-ball contact after extraction; original exposed boot surface remains untouched.'};r['ballClosure']={'addedVertexCount':len(ball['v']),'addedTriangleCount':len(ball['f']),'method':'Sphere-projected closure of the previously occluded contact, colored from its original football boundary. Original visible UV-mapped football surface retained.'};r['extractedBall']['sha256']=hashlib.sha256((WORK/r['assets']['ballGLB']).read_bytes()).hexdigest();r['extractedBall']['closureVertices']=len(ball['v']);r['extractedBall']['closureTriangles']=len(ball['f']);(WORK/'index.json').write_text(json.dumps(index,indent=2))

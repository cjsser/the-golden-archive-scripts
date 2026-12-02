"""Bake an independently generated Meshy bind mesh into the exhibition's 52-joint format.

Geometry is only transformed by a single rigid transform and uniform scale.
No inherited Messi shape, joint coordinates or skin weights are reused.
"""
import sys,json,copy,io,hashlib
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation
from PIL import Image
BASE=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(BASE.parent/'refinement-20261119/scripts'))
from glb_tools import *
ROOT=Path('D:/codingclassfinal/ballondor/public')
OUT=BASE/'public/motion/neutral-v2/lionel-messi';OUT.mkdir(parents=True,exist_ok=True)
SOURCE=Path(sys.argv[1]);d,b=read_glb(SOURCE)
template=json.loads((ROOT/'motion/neutral-v2/lionel-messi/rig.json').read_text())
names=template['names'];parents=template['parents'];lib=json.loads((ROOT/'motion/library.json').read_text())
world={}
def walk(i,parent):
 n=d['nodes'][i]
 if 'matrix' in n:m=np.asarray(n['matrix']).reshape(4,4).T
 else:
  m=np.eye(4);m[:3,:3]=Rotation.from_quat(n.get('rotation',[0,0,0,1])).as_matrix()@np.diag(n.get('scale',[1,1,1]));m[:3,3]=n.get('translation',[0,0,0])
 world[i]=parent@m
 for c in n.get('children',[]):walk(c,world[i])
for i in d['scenes'][d.get('scene',0)]['nodes']:walk(i,np.eye(4))
entries=[]
for i,n in enumerate(d['nodes']):
 if 'mesh' not in n:continue
 assert 'skin' in n,'Expected an independently rigged model'
 skin=d['skins'][n['skin']]
 for p in d['meshes'][n['mesh']]['primitives']:
  pos=accessor(d,b,p['attributes']['POSITION']).copy();pos=pos@world[i][:3,:3].T+world[i][:3,3]
  entries.append((i,p,skin,pos))
allpos=np.concatenate([e[3]for e in entries]);lo=allpos.min(0);hi=allpos.max(0);center=(lo+hi)/2;scale=2/(hi[1]-lo[1])
normalize=lambda p:(np.asarray(p)-center)*scale
bonepos={}
for _,_,skin,_ in entries:
 ibm=accessor(d,b,skin['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
 for j,ni in enumerate(skin['joints']):
  name=d['nodes'][ni].get('name','').split(':')[-1]
  # Bind matrices provide the rest pose even when an exported animation's
  # default node transforms represent its first frame.
  bind=np.linalg.inv(ibm[j]);bonepos[name]=normalize(bind[:3,3])
def collapse(name):
 name=name.split(':')[-1]
 if name in names:return name
 if 'Head' in name or name=='headfront':return 'Head'
 for side in ['Left','Right']:
  if name.startswith(side+'Hand'):return side+'Hand'
  if name.startswith(side+'Toe'):return side+'ToeBase'
 raise ValueError('Unmapped weighted joint '+name)
joints=[]
for name in names:
 if name in bonepos:joints.append(bonepos[name]);continue
 # Meshy supplies a rigid hand rather than finger bones. These compatibility
 # joints have zero skin influence; fingers follow their hand without distortion.
 side='Left'if name.startswith('Left')else 'Right';hand=bonepos[side+'Hand'];elbow=bonepos[side+'ForeArm'];direction=(hand-elbow)/np.linalg.norm(hand-elbow)
 segment=int(name[-1]);joints.append(hand+direction*(.035*segment))
joints=np.asarray(joints)
out=copy.deepcopy(d);buf=bytearray(b);out['nodes']=[];out['meshes']=[];out['scenes']=[{'nodes':[]}];out['scene']=0;out.pop('skins',None);out.pop('animations',None)
def add(arr,ctype,kind,target=34962):
 global buf
 buf+=b'\0'*((-len(buf))%4);off=len(buf);buf+=arr.tobytes();v={'buffer':0,'byteOffset':off,'byteLength':arr.nbytes}
 if target:v['target']=target
 out['bufferViews'].append(v);a={'bufferView':len(out['bufferViews'])-1,'componentType':ctype,'count':len(arr),'type':kind}
 if kind=='VEC3':a.update(min=arr.min(0).tolist(),max=arr.max(0).tolist())
 out['accessors'].append(a);return len(out['accessors'])-1
def top4(v):
 ix=np.argsort(v,axis=1)[:,-4:][:,::-1];w=np.take_along_axis(v,ix,axis=1);w/=np.maximum(w.sum(1,keepdims=True),1e-12);return ix.astype('u1'),w.astype('<f4')
sources=[];meshweights=[]
for ordinal,(ni,p,skin,pos)in enumerate(entries):
 p=copy.deepcopy(p);attrs=p['attributes'];pos=normalize(pos).astype('<f4');attrs['POSITION']=add(pos,5126,'VEC3')
 if 'NORMAL'in attrs:
  norm=accessor(d,b,attrs['NORMAL'])@np.linalg.inv(world[ni][:3,:3]);norm/=np.linalg.norm(norm,axis=1,keepdims=True);attrs['NORMAL']=add(norm.astype('<f4'),5126,'VEC3')
 attrs.pop('TANGENT',None)
 si=accessor(d,b,attrs.pop('JOINTS_0')).astype(int);wi=attrs.pop('WEIGHTS_0');sw=accessor(d,b,wi).astype(float)
 if d['accessors'][wi].get('normalized'):sw/=np.iinfo(np.dtype(DT[d['accessors'][wi]['componentType']])).max
 mapped=np.array([names.index(collapse(d['nodes'][j].get('name','')))for j in skin['joints']]);dense=np.zeros((len(pos),52),dtype=np.float32)
 for k in range(si.shape[1]):np.add.at(dense,(np.arange(len(pos)),mapped[si[:,k]]),sw[:,k])
 ids,weights=top4(dense);filename=f'mesh-weights-{ordinal}.bin';(OUT/filename).write_bytes(ids.tobytes()+weights.tobytes())
 meshweights.append({'url':f'/motion/neutral-v2/lionel-messi/{filename}','count':len(pos),'indexBytes':ids.nbytes})
 idx=accessor(d,b,p['indices']).reshape(-1,3).astype(int);uv=accessor(d,b,attrs['TEXCOORD_0']).copy() if 'TEXCOORD_0'in attrs else None
 sources.append((pos,idx,uv,dense,p.get('material',0)))
 out['meshes'].append({'name':'Messi frontal reconstruction','primitives':[p]});out['nodes'].append({'mesh':ordinal});out['scenes'][0]['nodes'].append(ordinal)
out['asset']['generator']='Golden Archive / new frontal-reference Meshy T-pose and independent Meshy rig, 2026-11-19'
out['buffers'][0]['byteLength']=len(buf);write_glb(OUT/'neutral.glb',out,buf);(OUT/'neutral-backup.glb').write_bytes((OUT/'neutral.glb').read_bytes())
# Area-weighted surface particles and barycentric skin weights share this mesh.
rng=np.random.default_rng(20261119);areas=[np.linalg.norm(np.cross(p[f[:,1]]-p[f[:,0]],p[f[:,2]]-p[f[:,0]]),axis=1)/2 for p,f,_,_,_ in sources];total=sum(a.sum()for a in areas)
pp=[];cc=[];ii=[];ww=[]
for (pos,faces,uv,dense,mat),area in zip(sources,areas):
 count=max(1,round(24000*area.sum()/total));selected=rng.choice(len(faces),count,p=area/area.sum());f=faces[selected];bary=rng.random((count,2));flip=bary.sum(1)>1;bary[flip]=1-bary[flip];bary=np.column_stack([1-bary.sum(1),bary]);pp.append((pos[f]*bary[:,:,None]).sum(1))
 pi,pw=top4((dense[f]*bary[:,:,None]).sum(1));ii.append(pi);ww.append(pw)
 material=d['materials'][mat].get('pbrMetallicRoughness',{});color=np.tile(np.array(material.get('baseColorFactor',[1,1,1,1])[:3],dtype=float),(count,1))
 if 'baseColorTexture'in material and uv is not None:
  tex=d['textures'][material['baseColorTexture']['index']];img=d['images'][tex['source']];view=d['bufferViews'][img['bufferView']];start=view.get('byteOffset',0);image=np.asarray(Image.open(io.BytesIO(b[start:start+view['byteLength']])).convert('RGB'))/255
  coords=(uv[f]*bary[:,:,None]).sum(1);x=np.clip(np.round(coords[:,0]*(image.shape[1]-1)).astype(int),0,image.shape[1]-1);y=np.clip(np.round(coords[:,1]*(image.shape[0]-1)).astype(int),0,image.shape[0]-1);color*=image[y,x]
 cc.append(color)
points=np.concatenate(pp);colors=np.concatenate(cc);pi=np.concatenate(ii);pw=np.concatenate(ww)
(OUT/'points.json').write_text(json.dumps({'positions':points.round(6).ravel().tolist(),'colors':colors.round(4).ravel().tolist()},separators=(',',':')))
(OUT/'point-weights.bin').write_bytes(pi.tobytes()+pw.tobytes())
allpos=normalize(allpos);lo=allpos.min(0);hi=allpos.max(0)
tails=[]
for i,name in enumerate(names):
 children=[j for j,p in enumerate(parents)if p==i];tails.append(joints[children[0]].tolist()if children else (joints[i]+[0,.025,0]).tolist())
spec={'playerId':'lionel-messi','version':'neutral-v2','restPose':'T-pose','neutralUrl':'/motion/neutral-v2/lionel-messi/neutral.glb','neutralBackupUrl':'/motion/neutral-v2/lionel-messi/neutral-backup.glb','riggedBackupUrl':'/motion/neutral-v2/lionel-messi/rigged-backup.glb','colorPointsUrl':'/motion/neutral-v2/lionel-messi/points.json','surfaceBounds':{'min':lo.tolist(),'max':hi.tolist(),'center':((lo+hi)/2).tolist(),'size':(hi-lo).tolist()},'names':names,'parents':parents,'joints':joints.tolist(),'tails':tails,'meshWeights':meshweights,'pointWeights':{'url':'/motion/neutral-v2/lionel-messi/point-weights.bin','count':len(points),'indexBytes':pi.nbytes},'rootScale':2/1.8,'groundOffsets':{key:[0]*len(clip['frames'])for key,clip in lib['clips'].items()},'actions':template['actions'],'approved':True,'method':'Fresh frontal photograph -> Meshy T-pose -> independent Meshy body markers and skinning; uniform scene normalization only.','weightMethod':'New Meshy rig weights; no weights transferred from rejected body. Surface particles use barycentric interpolation.','relaxedHands':False,'retargetTwistDegrees':{},'anatomyRevision':'2026-11-19 frontal-neutral rebuild','reconstructionNote':'2012 frontal studio kit. Reconstructed likeness and unseen surfaces. Original action sculpture remains separate.','sourceRigSHA256':hashlib.sha256(SOURCE.read_bytes()).hexdigest()}
(OUT/'rig.json').write_text(json.dumps(spec,indent=2))
(BASE/'proof/conversion.json').write_text(json.dumps({'source':str(SOURCE),'scale':scale,'center':center.tolist(),'vertices':len(allpos),'bodyJoints':{n:bonepos[n].tolist()for n in bonepos},'triangles':sum(len(s[1])for s in sources)},indent=2))
print('Converted new neutral model',len(allpos),'vertices',len(points),'particles',flush=True)

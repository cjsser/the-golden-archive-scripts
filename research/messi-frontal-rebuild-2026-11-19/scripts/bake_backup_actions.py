"""Export the same reviewed website joint motion into portable glTF clips."""
import json,sys,numpy as np
from pathlib import Path
from scipy.spatial.transform import Rotation
sys.path.insert(0,str(Path(__file__).parent));from glb_tools import *
BASE=Path(__file__).resolve().parents[1];OUT=BASE/'public/motion/neutral-v2/lionel-messi'
s=json.loads((OUT/'rig.json').read_text());poses=json.loads((BASE/'proof/messi-all-poses.json').read_text());lib=json.loads(Path('D:/codingclassfinal/ballondor/public/motion/library.json').read_text())
d,b=read_glb(OUT/'rigged-backup.glb');boneids=d['skins'][0]['joints'];d['animations']=[]
def add(arr,kind):
 global b
 arr=np.asarray(arr,dtype='<f4');b+=b'\0'*((-len(b))%4);off=len(b);b+=arr.tobytes();d['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':arr.nbytes});a={'bufferView':len(d['bufferViews'])-1,'componentType':5126,'count':len(arr),'type':kind}
 if kind=='SCALAR':a.update(min=[float(arr.min())],max=[float(arr.max())])
 d['accessors'].append(a);return len(d['accessors'])-1
for key,label in [('kick','01 Strike the ball'),('celebrate','02 Celebration'),('crouch','03 Low recovery')]:
 frames=poses[key];fps=lib['clips'][key].get('fps',30);t=add(np.arange(len(frames))/fps,'SCALAR');rot=np.array([p['real']for p in frames]).reshape(-1,52,4);dual=np.array([p['dual']for p in frames]).reshape(-1,52,4);local=np.empty_like(rot)
 for i,parent in enumerate(s['parents']):
  local[:,i]=rot[:,i]if parent<0 else (Rotation.from_quat(rot[:,parent]).inv()*Rotation.from_quat(rot[:,i])).as_quat()
  for f in range(1,len(local)):
   if np.dot(local[f,i],local[f-1,i])<0:local[f,i]*=-1
 r=rot[:,0];q=dual[:,0];root=Rotation.from_quat(r).apply(np.tile(s['joints'][0],(len(r),1)))+2*(r[:,3,None]*q[:,:3]-q[:,3,None]*r[:,:3]+np.cross(r[:,:3],q[:,:3]))
 animation={'name':label,'samplers':[],'channels':[]}
 def channel(node,path,values,kind):
  sampler=len(animation['samplers']);animation['samplers'].append({'input':t,'output':add(values,kind),'interpolation':'LINEAR'});animation['channels'].append({'sampler':sampler,'target':{'node':node,'path':path}})
 for i,node in enumerate(boneids):channel(node,'rotation',local[:,i],'VEC4')
 channel(boneids[0],'translation',root,'VEC3');d['animations'].append(animation)
d['buffers'][0]['byteLength']=len(b);write_glb(OUT/'rigged-backup.glb',d,b)
print('Baked three full movement clips into the downloadable skin')

import json,numpy as np
from pathlib import Path
from scipy.spatial.transform import Rotation
BASE=Path(__file__).resolve().parents[1];OUT=BASE/'public/motion/neutral-v2/lionel-messi'
s=json.loads((OUT/'rig.json').read_text());points=np.asarray(json.loads((OUT/'points.json').read_text())['positions']).reshape(-1,3)
raw=(OUT/'point-weights.bin').read_bytes();n=len(points);ids=np.frombuffer(raw,dtype='u1',count=n*4).reshape(-1,4);weights=np.frombuffer(raw,dtype='<f4',offset=n*4).reshape(-1,4)
poses=json.loads((BASE/'proof/messi-all-poses.json').read_text());lib=json.loads(Path('D:/codingclassfinal/ballondor/public/motion/library.json').read_text());sk=lib['skeleton']
feet=[i for i,n in enumerate(sk['jointNames'])if n in ['LeftFoot','RightFoot','LeftToeBase','RightToeBase','LeftToeEnd','RightToeEnd']]
bounds={}
for key,frames in poses.items():
 source_clearance=[]
 for frame in lib['clips'][key]['frames']:
  rot=[];pos=[]
  for i,(quat,parent)in enumerate(zip(frame['rotations'],sk['parents'])):
   q=Rotation.from_quat(quat)
   if parent<0:rot.append(q);pos.append(np.asarray(frame['root']))
   else:rot.append(rot[parent]*q);pos.append(pos[parent]+rot[parent].apply(sk['restPositions'][i]))
  source_clearance.append(min(pos[i][1]for i in feet))
 source_clearance=np.asarray(source_clearance);source_clearance=np.maximum(0,source_clearance-np.quantile(source_clearance,.08))*s['rootScale']
 lo=np.full(3,np.inf);hi=-lo
 for i,pose in enumerate(frames):
  real=np.asarray(pose['real']).reshape(-1,4);dual=np.asarray(pose['dual']).reshape(-1,4);rs=real[ids];ds=dual[ids]
  w=weights*np.where((rs[:,0,None,:]*rs).sum(-1)<0,-1,1);r=(rs*w[:,:,None]).sum(1);d=(ds*w[:,:,None]).sum(1);length=np.linalg.norm(r,axis=1)[:,None];r/=length;d/=length;d-=r*(r*d).sum(1)[:,None]
  p=points+2*np.cross(r[:,:3],np.cross(r[:,:3],points)+r[:,3,None]*points)+2*(r[:,3,None]*d[:,:3]-d[:,3,None]*r[:,:3]+np.cross(r[:,:3],d[:,:3]))
  target=s['surfaceBounds']['min'][1]+(source_clearance[i]if key in ['jump','header','celebrate','save']else 0)
  correction=target-float(p[:,1].min());s['groundOffsets'][key][i]+=correction;p[:,1]+=correction
  lo=np.minimum(lo,p.min(0));hi=np.maximum(hi,p.max(0))
 bounds[key]={'min':(lo-.04).tolist(),'max':(hi+.04).tolist()}
s['actionBounds']=bounds;s['motionBounds']={'min':np.min([x['min']for x in bounds.values()],0).tolist(),'max':np.max([x['max']for x in bounds.values()],0).tolist()}
(OUT/'rig.json').write_text(json.dumps(s,indent=2));print('Calibrated new-body contact across',sum(len(v)for v in poses.values()),'frames')

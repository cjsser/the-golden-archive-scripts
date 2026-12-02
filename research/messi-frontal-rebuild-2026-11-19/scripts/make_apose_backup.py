"""Derive an unbound A-pose inspection backup from the newly fitted T-pose rig."""
import sys,json,numpy as np
from pathlib import Path
from scipy.spatial.transform import Rotation
sys.path.insert(0,str(Path(__file__).parent));from glb_tools import *
OUT=Path(__file__).resolve().parents[1]/'public/motion/neutral-v2/lionel-messi';s=json.loads((OUT/'rig.json').read_text());j=np.array(s['joints']);parents=s['parents'];rot=[];positions=[]
for i,name in enumerate(s['names']):
 degrees=-35 if name.startswith('Left')and ('Arm'in name or 'Hand'in name)else 35 if name.startswith('Right')and ('Arm'in name or 'Hand'in name)else 0
 rot.append(Rotation.from_euler('z',degrees,degrees=True));parent=parents[i];positions.append(j[i]if parent<0 else positions[parent]+rot[parent].apply(j[i]-j[parent]))
real=np.array([r.as_quat()for r in rot]);translation=np.array(positions)-np.array([r.apply(p)for r,p in zip(rot,j)]);dual=np.empty_like(real);dual[:,:3]=.5*(real[:,3,None]*translation+np.cross(translation,real[:,:3]));dual[:,3]=-.5*np.sum(translation*real[:,:3],axis=1)
d,b=read_glb(OUT/'neutral.glb')
for p,w in zip(primitives(d),s['meshWeights']):
 n=w['count'];raw=(OUT/Path(w['url']).name).read_bytes();ids=np.frombuffer(raw,dtype='u1',count=n*4).reshape(-1,4);weights=np.frombuffer(raw,dtype='<f4',offset=w['indexBytes']).reshape(-1,4);rs=real[ids];ds=dual[ids];weights=weights*np.where((rs[:,0,None,:]*rs).sum(-1)<0,-1,1);r=(rs*weights[:,:,None]).sum(1);q=(ds*weights[:,:,None]).sum(1);length=np.linalg.norm(r,axis=1)[:,None];r/=length;q/=length;q-=r*(r*q).sum(1)[:,None]
 pos=accessor(d,b,p['attributes']['POSITION']);pos[:]=pos+2*np.cross(r[:,:3],np.cross(r[:,:3],pos)+r[:,3,None]*pos)+2*(r[:,3,None]*q[:,:3]-q[:,3,None]*r[:,:3]+np.cross(r[:,:3],q[:,:3]));a=d['accessors'][p['attributes']['POSITION']];a.update(min=pos.min(0).tolist(),max=pos.max(0).tolist())
 if 'NORMAL'in p['attributes']:
  normal=accessor(d,b,p['attributes']['NORMAL']);normal[:]=normal+2*np.cross(r[:,:3],np.cross(r[:,:3],normal)+r[:,3,None]*normal)
d['asset']['extras']={'purpose':'Unbound A-pose study derived from the new frontal-reference T-pose and corrected pelvis rig. The independent pre-binding source is meshy-tpose-unbound.glb.'};write_glb(OUT/'a-pose-study.glb',d,b);print('A-pose inspection backup saved')

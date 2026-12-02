"""Validate the actual downloadable GLB payloads, independently of browser skinning."""
from pathlib import Path
import argparse,json,struct,numpy as np
ap=argparse.ArgumentParser();ap.add_argument('--rigdir',required=True);ap.add_argument('--out',required=True);args=ap.parse_args()
folder=Path(args.rigdir);rigs=json.loads((folder/'index.json').read_text())['items'];reports=[]
for id,rig in rigs.items():
 data=(folder/(id+'-rigged.glb')).read_bytes();length=struct.unpack_from('<I',data,12)[0];doc=json.loads(data[20:20+length]);binary=data[28+length:]
 assert struct.unpack_from('<I',data,8)[0]==len(data)
 def read(index):
  a=doc['accessors'][index];view=doc['bufferViews'][a['bufferView']];dtype=np.dtype({5126:'<f4',5121:'u1',5123:'<u2',5125:'<u4'}[a['componentType']]);n={'SCALAR':1,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
  return np.ndarray((a['count'],n),dtype=dtype,buffer=binary,offset=view.get('byteOffset',0)+a.get('byteOffset',0),strides=(view.get('byteStride',n*dtype.itemsize),dtype.itemsize)).copy()
 assert len(doc['skins'])==1 and len(doc['skins'][0]['joints'])==19,id
 joints=doc['skins'][0]['joints'];assert [doc['nodes'][j]['name'] for j in joints]==rig['names']
 inverse=read(doc['skins'][0]['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
 np.testing.assert_allclose(inverse[:,:3,3],-np.array(rig['positions']),atol=2e-7)
 assert len(doc['animations'])==3,id
 frames=0
 for animation in doc['animations']:
  assert len(animation['channels'])==20,id
  rotations=0
  for channel in animation['channels']:
   sampler=animation['samplers'][channel['sampler']];times=read(sampler['input']).ravel();values=read(sampler['output']);assert len(times)==len(values)
   assert np.all(np.diff(times)>0) and times[0]==0 and np.all(np.isfinite(values)),id
   if channel['target']['path']=='rotation':
    rotations+=1;np.testing.assert_allclose(np.linalg.norm(values,axis=1),1,atol=2e-6)
    assert abs(np.dot(values[0],values[-1]))>1-1e-6,(id,animation['name'],'loop seam')
   else:assert channel['target']['path']=='translation' and channel['target']['node']==joints[0]
  assert rotations==19;frames+=len(times)
 for mesh in doc['meshes']:
  for primitive in mesh['primitives']:
   indices=read(primitive['attributes']['JOINTS_0']);weights=read(primitive['attributes']['WEIGHTS_0']);assert indices.max()<19 and weights.min()>=0
   np.testing.assert_allclose(weights.sum(axis=1),1,atol=2e-6)
 reports.append({'player':id,'clips':3,'joints':19,'frames':frames,'passed':True})
assert len(reports)==48
Path(args.out).write_text(json.dumps({'players':48,'clips':144,'passed':True,'results':reports},indent=2))
print('PASS 48 actual GLB files / 144 clips / 19 joints each; finite normalized data and seamless loops.')

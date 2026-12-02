import sys,json,numpy as np,hashlib,copy
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parent))
from glb_tools import *
BASE=Path(__file__).parent.parent;OUT=BASE/'public/motion/neutral-v2/lionel-messi';spec=json.loads((OUT/'rig.json').read_text())
# Portable, genuinely skinned backup in the corrected bind pose.
doc,blob=read_glb(OUT/'neutral.glb')
def add(array,component,kind,target=None):
 global blob
 blob+=b'\0'*((-len(blob))%4);offset=len(blob);raw=array.tobytes();blob+=raw;view={'buffer':0,'byteOffset':offset,'byteLength':len(raw)}
 if target:view['target']=target
 doc['bufferViews'].append(view);doc['accessors'].append({'bufferView':len(doc['bufferViews'])-1,'componentType':component,'count':len(array),'type':kind});return len(doc['accessors'])-1
for prim,w in zip(primitives(doc),spec['meshWeights']):
 raw=(OUT/Path(w['url']).name).read_bytes();n=w['count'];prim['attributes']['JOINTS_0']=add(np.frombuffer(raw,dtype='u1',count=n*4).reshape(n,4),5121,'VEC4',34962);prim['attributes']['WEIGHTS_0']=add(np.frombuffer(raw,dtype='<f4',count=n*4,offset=w['indexBytes']).reshape(n,4),5126,'VEC4',34962)
first=len(doc['nodes']);joints=np.asarray(spec['joints']);inv=np.tile(np.eye(4,dtype='<f4'),(len(joints),1,1));inv[:,:3,3]=-joints
for i,(name,parent) in enumerate(zip(spec['names'],spec['parents'])):
 node={'name':'mixamorig:'+name,'translation':(joints[i]-joints[parent] if parent>=0 else joints[i]).tolist()};children=[first+j for j,p in enumerate(spec['parents']) if p==i]
 if children:node['children']=children
 doc['nodes'].append(node)
for node in doc['nodes'][:first]:
 if 'mesh' in node:node['skin']=0
doc['skins']=[{'joints':list(range(first,first+len(joints))),'skeleton':first,'inverseBindMatrices':add(inv.transpose(0,2,1).reshape(-1,16),5126,'MAT4')}];doc['scenes'][doc.get('scene',0)]['nodes'].append(first);doc['buffers'][0]['byteLength']=len(blob);write_glb(OUT/'rigged-backup.glb',doc,blob)
index=json.loads(Path('D:/codingclassfinal/ballondor/public/motion/neutral-v2/index.json').read_text());index['items']['lionel-messi']['neutralSHA256']=hashlib.sha256((OUT/'neutral.glb').read_bytes()).hexdigest();index['items']['lionel-messi']['anatomyRevision']='2026-11-19';(OUT.parent/'index.json').write_text(json.dumps(index,indent=2))
print('Corrected motion bounds, floor contact and skinned backup saved.',flush=True)

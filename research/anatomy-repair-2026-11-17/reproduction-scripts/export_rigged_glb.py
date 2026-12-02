"""Add a genuine glTF skin and 19-joint hierarchy to copies of museum LODs."""
from pathlib import Path
import json,struct,argparse,numpy as np
ROOT=Path(r'D:\codingclassfinal\ballondor')
parser=argparse.ArgumentParser();parser.add_argument('--rigdir',required=True);args=parser.parse_args()
OUT=Path(args.rigdir)
index=json.loads((ROOT/'public/models/sculptures/index.json').read_text())['items']
rigs=json.loads((OUT/'index.json').read_text())
for name,rig in rigs['items'].items():
    source=ROOT/'public'/index[name]['texturedMuseumUrl'].lstrip('/')
    b=source.read_bytes();n=struct.unpack_from('<I',b,12)[0];doc=json.loads(b[20:20+n]);buf=bytearray(b[28+n:])
    def append(data,component,count,kind,target=None):
        while len(buf)%4:buf.append(0)
        offset=len(buf);buf.extend(data);view={'buffer':0,'byteOffset':offset,'byteLength':len(data)}
        if target:view['target']=target
        vi=len(doc.setdefault('bufferViews',[]));doc['bufferViews'].append(view)
        ai=len(doc.setdefault('accessors',[]));doc['accessors'].append({'bufferView':vi,'componentType':component,'count':count,'type':kind});return ai
    positions=np.array(rig['positions']);parents=rig['parents'];base=len(doc['nodes'])
    for i,p in enumerate(positions):
        local=p-positions[parents[i]]if parents[i]>=0 else p
        node={'name':rig['names'][i],'translation':local.tolist()};children=[base+j for j,par in enumerate(parents)if par==i]
        if children:node['children']=children
        doc['nodes'].append(node)
    matrices=np.tile(np.eye(4,dtype='<f4'),(19,1,1));matrices[:,:3,3]=-positions
    inverse=append(matrices.transpose(0,2,1).copy().tobytes(),5126,19,'MAT4')
    skinIndex=len(doc.setdefault('skins',[]));doc['skins'].append({'name':name+' / fitted anatomical skin','joints':list(range(base,base+19)),'skeleton':base,'inverseBindMatrices':inverse})
    ordinal=0
    for node in doc['nodes'][:base]:
        if 'mesh'not in node:continue
        node['skin']=skinIndex
        for primitive in doc['meshes'][node['mesh']]['primitives']:
            spec=rig['meshWeights'][ordinal];raw=(OUT/Path(spec['url']).name).read_bytes();count=spec['count'];split=spec['indexBytes'];primitive['attributes']['JOINTS_0']=append(raw[:split],5121,count,'VEC4',34962);primitive['attributes']['WEIGHTS_0']=append(raw[split:],5126,count,'VEC4',34962);ordinal+=1
    doc['scenes'][doc.get('scene',0)]['nodes'].append(base)
    doc['asset']['generator']='Golden Archive / source-preserving anatomical19-joint topology skin binding v3'
    doc['asset']['extras']={'poseFit':rig['method'],'limitations':rig['limitations'],'originalMeshPreserved':True,'sourceContacts':rig.get('contacts',[]),'lockedSourceContactJoints':rig.get('lockedJoints',[]),'skinningNote':'Standard glTF linear blend skinning; website uses volume-preserving dual quaternions.'}
    doc['buffers'][0]['byteLength']=len(buf)
    while len(buf)%4:buf.append(0)
    js=json.dumps(doc,separators=(',',':')).encode();js+=b' '*((-len(js))%4)
    result=struct.pack('<III',0x46546c67,2,12+8+len(js)+8+len(buf))+struct.pack('<II',len(js),0x4e4f534a)+js+struct.pack('<II',len(buf),0x004e4942)+buf
    (OUT/f'{name}-rigged.glb').write_bytes(result);rig['riggedUrl']=f'/motion/rigs/{name}-rigged.glb'
    (OUT/f'{name}.json').write_text(json.dumps(rig),encoding='utf-8')
(OUT/'index.json').write_text(json.dumps(rigs),encoding='utf-8')
print('Exported',len(rigs['items']),'skinned GLB files; originals untouched.')

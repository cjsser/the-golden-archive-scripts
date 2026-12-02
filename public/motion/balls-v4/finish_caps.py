import json,struct,hashlib,numpy as np
from pathlib import Path
from build_ball_assets import WORK,load
index=json.loads((WORK/'index.json').read_text());r=index['items']['ronaldo']
for relative,kind in [(r['assets']['ballGLB'],'ball'),(r['bodyClosure']['url'],'boot')]:
 path=WORK/relative;doc,binary,acc=load(path);pr=doc['meshes'][0]['primitives'][-1];colors=acc(pr['attributes']['COLOR_0']);v=acc(pr['attributes']['POSITION']);
 if kind=='ball':rgb=np.repeat([[.025,.03,.04]],len(colors),axis=0)
 else:
  y=v[:,1]+r['bodyClosure']['center'][1];t=np.clip((y-.30)/.08,0,1);t=t*t*(3-2*t);rgb=np.array([.035,.26,.40])[None]*(1-t[:,None])+np.array([.79,.81,.82])[None]*t[:,None]
 colors[:,:3]=np.where(rgb<=.04045,rgb/12.92,((rgb+.055)/1.055)**2.4);a=doc['accessors'][pr['attributes']['COLOR_0']];bv=doc['bufferViews'][a['bufferView']];offset=bv.get('byteOffset',0)+a.get('byteOffset',0);out=bytearray(binary);out[offset:offset+colors.nbytes]=colors.astype('<f4').tobytes();j=json.dumps(doc,separators=(',',':')).encode();j+=b' '*((-len(j))%4);b=bytes(out);b+=b'\0'*((-len(b))%4);path.write_bytes(struct.pack('<III',0x46546c67,2,12+8+len(j)+8+len(b))+struct.pack('<II',len(j),0x4e4f534a)+j+struct.pack('<II',len(b),0x004e4942)+b)
r['extractedBall']['sha256']=hashlib.sha256((WORK/r['assets']['ballGLB']).read_bytes()).hexdigest();r['ballClosure']['method']='Sphere-projected closure of the occluded contact with a dark panel matching the football palette; original visible UV-mapped surface retained.';(WORK/'index.json').write_text(json.dumps(index,indent=2))

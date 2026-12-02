import json,struct,numpy as np
from pathlib import Path
DT={5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}
SZ={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def read_glb(path):
 raw=Path(path).read_bytes(); n=struct.unpack_from('<I',raw,12)[0]
 doc=json.loads(raw[20:20+n]); start=20+n; size=struct.unpack_from('<I',raw,start)[0]
 return doc,bytearray(raw[start+8:start+8+size])
def accessor(doc,blob,i):
 a=doc['accessors'][i]; b=doc['bufferViews'][a['bufferView']]; dt=np.dtype(DT[a['componentType']]); width=SZ[a['type']]
 return np.ndarray((a['count'],width),dtype=dt,buffer=blob,offset=b.get('byteOffset',0)+a.get('byteOffset',0),strides=(b.get('byteStride',width*dt.itemsize),dt.itemsize))
def write_glb(path,doc,blob):
 j=json.dumps(doc,separators=(',',':')).encode(); j+=b' '*((-len(j))%4); blob+=b'\0'*((-len(blob))%4)
 Path(path).write_bytes(struct.pack('<III',0x46546c67,2,28+len(j)+len(blob))+struct.pack('<II',len(j),0x4e4f534a)+j+struct.pack('<II',len(blob),0x004e4942)+blob)
def primitives(doc):
 # Match the scene traversal used by GLTFLoader rather than mesh table order.
 result=[]
 def visit(i):
  n=doc['nodes'][i]
  if 'mesh' in n: result.extend(doc['meshes'][n['mesh']]['primitives'])
  for c in n.get('children',[]): visit(c)
 for i in doc['scenes'][doc.get('scene',0)]['nodes']:visit(i)
 return result

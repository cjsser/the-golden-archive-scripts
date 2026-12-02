from pathlib import Path
import sys,json,numpy as np
BASE=Path(__file__).resolve().parent;sys.path.insert(0,str(BASE.parent/'messi-neutral-rebuild-20261119/scripts'))
from glb_tools import *
folder=BASE/'public/motion/neutral-v2/lionel-messi';spec=json.loads((folder/'rig.json').read_text());doc,blob=read_glb(folder/'rigged-backup.glb')
for prim,item in zip(primitives(doc),spec['meshWeights']):
    raw=(folder/Path(item['url']).name).read_bytes();n=item['count'];ids=np.frombuffer(raw,dtype='u1',count=n*4).reshape(-1,4);weights=np.frombuffer(raw,dtype='<f4',offset=item['indexBytes']).reshape(-1,4)
    accessor(doc,blob,prim['attributes']['JOINTS_0'])[:]=ids
    accessor(doc,blob,prim['attributes']['WEIGHTS_0'])[:]=weights
doc['asset']['extras']={'revision':spec['anatomyRevision'],'change':'Torso skin weights only; original skeleton and three embedded clips preserved.'}
write_glb(folder/'rigged-backup.glb',doc,blob)
assert len(doc.get('animations',[]))==3
print('Portable skin updated; 3 clips preserved')

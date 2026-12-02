from pathlib import Path
import sys,json,shutil
import numpy as np
BASE=Path(__file__).resolve().parent
PREV=BASE.parent/'messi-neutral-rebuild-20261119'
ROOT=Path('D:/codingclassfinal/ballondor/public')
sys.path.insert(0,str(PREV/'scripts'))
from glb_tools import *
for group in ['neutral-v2','museum-v3']:
    source=ROOT/'motion'/group/'lionel-messi'
    for prefix in ['before','public']:
        target=BASE/prefix/'motion'/group/'lionel-messi'
        if not target.exists():shutil.copytree(source,target)
(BASE/'proof').mkdir(exist_ok=True)
folder=BASE/'before/motion/neutral-v2/lionel-messi'
r=json.loads((folder/'rig.json').read_text());d,b=read_glb(folder/'neutral.glb')
p=accessor(d,b,primitives(d)[0]['attributes']['POSITION'])
w=r['meshWeights'][0];raw=(folder/Path(w['url']).name).read_bytes();ids=np.frombuffer(raw,dtype='u1',count=w['count']*4).reshape(-1,4);v=np.frombuffer(raw,dtype='<f4',offset=w['indexBytes']).reshape(-1,4)
dense=np.zeros((len(p),52));np.add.at(dense,(np.arange(len(p))[:,None],ids),v)
report={}
for name,mask in {
 'abdomen':(abs(p[:,0])<.18)&(p[:,1]>.05)&(p[:,1]<.28),
 'sternum':(abs(p[:,0])<.10)&(p[:,1]>.35)&(p[:,1]<.55),
 'chest':(abs(p[:,0])<.18)&(p[:,1]>.35)&(p[:,1]<.55),
 'armpit':(abs(p[:,0])>.18)&(abs(p[:,0])<.29)&(p[:,1]>.35)&(p[:,1]<.56),
}.items():
    report[name]={'vertices':int(mask.sum()),'meanWeights':{r['names'][i]:round(float(dense[mask,i].mean()),4) for i in range(52) if dense[mask,i].mean()>.0001},'maxUpperArmWeight':float(dense[mask][:,[7,26]].sum(1).max())}
(BASE/'proof/weight-audit.json').write_text(json.dumps(report,indent=2))
print(json.dumps(report,indent=2))
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
front=p[:,2]>.015
fig,axes=plt.subplots(1,3,figsize=(15,7),facecolor='#eeeeee')
for ax,(title,joints) in zip(axes,[('Upper-arm influence',[7,26]),('Clavicle influence',[6,25]),('Abdomen / Spine influence',[1])]):
    idx=front&(p[:,1]>-.1)&(p[:,1]<.72)
    z=ax.scatter(p[idx,0],p[idx,1],c=dense[idx][:,joints].sum(1),s=.6,vmin=0,vmax=1,cmap='turbo');ax.set_aspect('equal');ax.set_title(title);ax.set_xlim(-.6,.6);ax.set_ylim(-.1,.72);fig.colorbar(z,ax=ax,shrink=.6)
fig.tight_layout();fig.savefig(BASE/'proof/before-weights.png',dpi=140)

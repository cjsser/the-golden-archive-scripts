from pathlib import Path
import sys,json,shutil,numpy as np
BASE=Path(__file__).resolve().parent;PREV=BASE.parent/'messi-neutral-rebuild-20261119';ROOT=Path('D:/codingclassfinal/ballondor/public')
sys.path.insert(0,str(PREV/'scripts'));from glb_tools import *
(BASE/'proof').mkdir(parents=True,exist_ok=True)
for version in ['neutral-v2','museum-v3']:
    source=ROOT/'motion'/version/'lionel-messi'
    for prefix in ['before','public']:
        dest=BASE/prefix/'motion'/version/'lionel-messi'
        if not dest.exists():shutil.copytree(source,dest)
report={}
for pid in ['lionel-messi','cristiano-ronaldo','kaka','luka-modric']:
    folder=ROOT/'motion/neutral-v2'/pid;doc,blob=read_glb(folder/'neutral.glb');positions=np.concatenate([accessor(doc,blob,p['attributes']['POSITION']) for p in primitives(doc)])
    rows=[]
    for y in np.arange(-.02,.61,.05):
        p=positions[(abs(positions[:,1]-y)<.022)&(abs(positions[:,0])<.19)]
        rows.append({'height':round(float(y),2),'front':round(float(np.percentile(p[:,2],90)),4),'back':round(float(np.percentile(p[:,2],10)),4),'depth':round(float(np.percentile(p[:,2],90)-np.percentile(p[:,2],10)),4)})
    report[pid]=rows
(BASE/'proof/torso-profiles.json').write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2))

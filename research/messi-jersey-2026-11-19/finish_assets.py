from pathlib import Path
import sys,json,shutil,hashlib,numpy as np
BASE=Path(__file__).resolve().parent;PREV=BASE.parent/'messi-neutral-rebuild-20261119';ROOT=Path('D:/codingclassfinal/ballondor/public')
sys.path.insert(0,str(PREV/'scripts'));from glb_tools import *
folder=BASE/'public/motion/neutral-v2/lionel-messi';doc,blob=read_glb(folder/'neutral.glb');portable,pb=read_glb(BASE/'before/motion/neutral-v2/lionel-messi/rigged-backup.glb')
for source,target in zip(primitives(doc),primitives(portable)):
    for key in ['POSITION','NORMAL']:
        accessor(portable,pb,target['attributes'][key])[:]=accessor(doc,blob,source['attributes'][key])
    a=portable['accessors'][target['attributes']['POSITION']];p=accessor(portable,pb,target['attributes']['POSITION']);a.update(min=p.min(0).tolist(),max=p.max(0).tolist())
portable['asset'].setdefault('extras',{})['garmentRevision']='2026-11-19 fitted jersey and waist folds';write_glb(folder/'rigged-backup.glb',portable,pb)
assert len(portable['animations'])==3
scripts=BASE/'scripts';scripts.mkdir(exist_ok=True)
for name in ['make_apose_backup.py','glb_tools.py','verify_motion.mjs']:
    shutil.copy2(PREV/'scripts'/name,scripts/name)
for name in ['neutral-motion.js','motion-rig.js','study-football.js','source-football.js']:
    shutil.copy2(ROOT/name,BASE/'public'/name)
(BASE/'public/package.json').write_text('{"type":"module"}')
index=json.loads((ROOT/'motion/neutral-v2/index.json').read_text());index['items']['lionel-messi']['neutralSHA256']=hashlib.sha256((folder/'neutral.glb').read_bytes()).hexdigest();index['items']['lionel-messi']['anatomyRevision']='2026-11-19 fitted jersey and waist folds';(folder.parent/'index.json').write_text(json.dumps(index,indent=2))
print('Portable skin, three clips, runtime QA files and Messi index prepared')

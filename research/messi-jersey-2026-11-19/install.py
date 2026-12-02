from pathlib import Path
import json,hashlib,shutil,datetime,sys

BASE=Path(__file__).resolve().parent
ROOT=Path('D:/codingclassfinal/ballondor').resolve()
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
names=[]
for group in ['neutral-v2','museum-v3']:
    folder=Path('motion')/group/'lionel-messi'
    names.extend(folder/x for x in ['neutral.glb','points.json','rig.json'])
names.extend(Path('motion/neutral-v2/lionel-messi')/x for x in ['neutral-backup.glb','rigged-backup.glb','a-pose-study.glb'])

assert json.loads((BASE/'proof/motion-verification.json').read_text())['passed']
assert json.loads((BASE/'proof/garment-verification.json').read_text())['passed']
for rel in names:
    assert sha(ROOT/'public'/rel)==sha(BASE/'before'/rel), 'Installed asset changed since audit: '+str(rel)
for group in ['neutral-v2','museum-v3']:
    folder=Path('motion')/group/'lionel-messi'
    old=json.loads((BASE/'before'/folder/'rig.json').read_text())
    new=json.loads((BASE/'public'/folder/'rig.json').read_text())
    for key in ['joints','parents','groundOffsets','rootScale','surfaceBounds','meshWeights','pointWeights']:
        assert old[key]==new[key], 'Unexpected rig change: '+key
    for item in old['meshWeights']+[old['pointWeights']]:
        name=Path(item['url']).name
        assert sha(ROOT/'public'/folder/name)==sha(BASE/'before'/folder/name)==sha(BASE/'public'/folder/name)
if '--install' not in sys.argv:
    print('Ready: nine Messi assets, his index hash and revision; all other players and page code preserved.')
    raise SystemExit()

backup=ROOT/'work'/('messi-jersey-backup-'+datetime.datetime.now().strftime('%Y%m%d-%H%M%S'))
backup.mkdir(parents=True,exist_ok=False)
manifest=[]
for rel in names:
    target=ROOT/'public'/rel;save=backup/'public'/rel
    save.parent.mkdir(parents=True,exist_ok=True)
    shutil.copy2(target,save)
    shutil.copy2(BASE/'public'/rel,target)
    assert sha(target)==sha(BASE/'public'/rel)
    manifest.append({'path':('public'/rel).as_posix(),'before':sha(save),'after':sha(target)})

indexpath=ROOT/'public/motion/neutral-v2/index.json'
save=backup/'public/motion/neutral-v2/index.json'
shutil.copy2(indexpath,save)
old=json.loads(indexpath.read_text());index=json.loads(indexpath.read_text())
index['items']['lionel-messi']['anatomyRevision']='2026-11-19 fitted jersey and waist folds'
index['items']['lionel-messi']['neutralSHA256']=sha(ROOT/'public/motion/neutral-v2/lionel-messi/neutral.glb')
assert all(index['items'][k]==old['items'][k] for k in old['items'] if k!='lionel-messi')
indexpath.write_text(json.dumps(index,indent=2))
manifest.append({'path':'public/motion/neutral-v2/index.json','before':sha(save),'after':sha(indexpath)})

result={'installed':True,'backup':str(backup),'files':manifest,'onlyIndexChanges':['Messi anatomyRevision','Messi neutralSHA256'],'unchanged':['other players','page code','static celebration sculpture','skin weights','skeleton','UV and kit textures']}
(BASE/'proof/install-manifest.json').write_text(json.dumps(result,indent=2))
(backup/'manifest.json').write_text(json.dumps(result,indent=2))
research=ROOT/'research/messi-jersey-2026-11-19';research.mkdir(parents=True,exist_ok=True)
for file in BASE.glob('*.py'):shutil.copy2(file,research/file.name)
shutil.copy2(BASE/'README.md',research/'README.md')
(research/'proof').mkdir(exist_ok=True)
for file in (BASE/'proof').iterdir():
    if file.suffix in ['.json','.png','.jpg']:shutil.copy2(file,research/'proof'/file.name)
print(json.dumps({'installed':True,'backup':str(backup),'assets':len(names),'research':str(research)},indent=2))

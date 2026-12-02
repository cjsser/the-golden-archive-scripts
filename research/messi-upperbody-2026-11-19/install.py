from pathlib import Path
import json,hashlib,shutil,datetime,sys
BASE=Path(__file__).resolve().parent;ROOT=Path('D:/codingclassfinal/ballondor').resolve()
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
names=[]
for group in ['neutral-v2','museum-v3']:
    folder=Path('motion')/group/'lionel-messi'
    for name in ['rig.json','mesh-weights-0.bin','point-weights.bin']:
        names.append(folder/name)
names.extend(Path('motion/neutral-v2/lionel-messi')/x for x in ['rigged-backup.glb','a-pose-study.glb'])
assert json.loads((BASE/'proof/motion-verification.json').read_text())['passed']
for group in ['neutral-v2','museum-v3']:
    folder=Path('motion')/group/'lionel-messi'
    before=BASE/'before'/folder;current=ROOT/'public'/folder;after=BASE/'public'/folder
    for name in ['neutral.glb','points.json']:
        assert sha(before/name)==sha(after/name)==sha(current/name), 'Unexpected change to source shape or colour'
    a=json.loads((before/'rig.json').read_text());b=json.loads((after/'rig.json').read_text())
    for key in ['joints','parents','groundOffsets','rootScale','surfaceBounds']:
        assert a[key]==b[key], 'Unexpected skeleton/size change'
for rel in names:
    assert sha(ROOT/'public'/rel)==sha(BASE/'before'/rel), 'Installed file changed since audit: '+str(rel)
if '--install' not in sys.argv:
    print('Ready: 8 Messi-specific asset files and his index metadata; shape, joint positions and other players preserved.')
    raise SystemExit()
backup=ROOT/'work'/('messi-upperbody-backup-'+datetime.datetime.now().strftime('%Y%m%d-%H%M%S'))
backup.mkdir(parents=True,exist_ok=False);manifest=[]
for rel in names:
    target=ROOT/'public'/rel;save=backup/'public'/rel;save.parent.mkdir(parents=True,exist_ok=True)
    shutil.copy2(target,save);shutil.copy2(BASE/'public'/rel,target)
    assert sha(target)==sha(BASE/'public'/rel)
    manifest.append({'path':('public'/rel).as_posix(),'before':sha(save),'after':sha(target)})
indexpath=ROOT/'public/motion/neutral-v2/index.json';save=backup/'public/motion/neutral-v2/index.json';save.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(indexpath,save)
index=json.loads(indexpath.read_text());old=json.loads(indexpath.read_text());index['items']['lionel-messi']['anatomyRevision']='2026-11-19 frontal-neutral / torso weight refinement'
assert all(index['items'][k]==old['items'][k] for k in old['items'] if k!='lionel-messi')
indexpath.write_text(json.dumps(index,indent=2))
result={'backup':str(backup),'files':manifest,'onlyIndexChange':'Messi anatomyRevision','neutralShapeChanged':False,'jointPositionsChanged':False}
(BASE/'proof/install-manifest.json').write_text(json.dumps(result,indent=2));(backup/'manifest.json').write_text(json.dumps(result,indent=2))
research=ROOT/'research/messi-upperbody-2026-11-19';research.mkdir(parents=True,exist_ok=True)
for file in BASE.glob('*.py'):shutil.copy2(file,research/file.name)
shutil.copy2(BASE/'README.md',research/'README.md')
for file in (BASE/'proof').iterdir():
    if file.suffix in ['.json','.png','.jpg']:
        (research/'proof').mkdir(exist_ok=True);shutil.copy2(file,research/'proof'/file.name)
print(json.dumps({'installed':True,'backup':str(backup),'files':len(names),'research':str(research)},indent=2))

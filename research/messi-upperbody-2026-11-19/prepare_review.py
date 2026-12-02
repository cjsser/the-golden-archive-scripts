from pathlib import Path
import json,shutil
BASE=Path(__file__).resolve().parent;PREV=BASE.parent/'messi-neutral-rebuild-20261119';PUBLIC=PREV/'public'
for version,source_prefix in [('before','before'),('after','public')]:
 for group in ['neutral-v2','museum-v3']:
    source=BASE/source_prefix/'motion'/group/'lionel-messi';dest=PUBLIC/'upperbody-review'/version/'motion'/group/'lionel-messi';dest.mkdir(parents=True,exist_ok=True)
    spec=json.loads((source/'rig.json').read_text());prefix='/upperbody-review/'+version
    for item in spec['meshWeights']+[spec['pointWeights']]:
        name=Path(item['url']).name;shutil.copy2(source/name,dest/name);item['url']=prefix+item['url']
    (dest/'rig.json').write_text(json.dumps(spec))
html=(PUBLIC/'messi-review.html').read_text(encoding='utf-8')
html=html.replace('Lionel Messi / new frontal-reference body','Messi / torso and shoulder review').replace('Independent T-pose reconstruction and skeletal binding','Chest, armpit and abdomen — deformation comparison')
html=html.replace('<nav>','<nav><a style="color:#e9cd7d" href="?revision=before">Before</a><a style="color:#e9cd7d" href="?revision=after">After</a><a style="color:#e9cd7d" href="?revision=after&museum=1">Museum</a>')
html=html.replace("const spec=await(await fetch('/motion/neutral-v2/lionel-messi/rig.json',{cache:'no-cache'}))", "const query=new URLSearchParams(location.search),group=query.has('museum')?'museum-v3':'neutral-v2',revision=query.get('revision')==='before'?'before':'after';const spec=await(await fetch('/upperbody-review/'+revision+'/motion/'+group+'/lionel-messi/rig.json',{cache:'no-cache'}))")
html=html.replace("let action='rest',t=0,playing=true,mode='Colour'", "let action='celebrate',t=library.clips.celebrate.duration*.5,playing=false,mode='Colour'")
(PUBLIC/'upperbody-review.html').write_text(html,encoding='utf-8')
# Preserve an executable QA copy and the unchanged runtime dependencies for tests.
(BASE/'public/package.json').write_text('{"type":"module"}')
for filename in ['neutral-motion.js','motion-rig.js','study-football.js','source-football.js']:
    shutil.copy2(Path('D:/codingclassfinal/ballondor/public')/filename,BASE/'public'/filename)
scripts=BASE/'scripts';scripts.mkdir(exist_ok=True)
for filename in ['verify_motion.mjs','glb_tools.py','make_apose_backup.py']:
    shutil.copy2(PREV/'scripts'/filename,scripts/filename)
shutil.copy2(Path('D:/codingclassfinal/ballondor/public/motion/neutral-v2/index.json'),BASE/'public/motion/neutral-v2/index.json')
print('Review prepared at http://127.0.0.1:8775/upperbody-review.html')

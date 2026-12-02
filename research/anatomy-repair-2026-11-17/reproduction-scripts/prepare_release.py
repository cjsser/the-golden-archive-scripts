"""Prepare an isolated, versioned release; leave active website files untouched."""
from pathlib import Path
import argparse,json,shutil,hashlib
ap=argparse.ArgumentParser();ap.add_argument('--rigdir',required=True);args=ap.parse_args()
work=Path(__file__).resolve().parent;source=Path(args.rigdir).resolve();release=work/'release';rigs=release/'rigs-anatomy-v3';rigs.mkdir(parents=True,exist_ok=True)
index=json.loads((source/'index.json').read_text());assert len(index['items'])==48
for id,item in index['items'].items():
 assert item.get('motionBounds'),id+' missing animated framing bounds'
 for spec in [*item['meshWeights'],item['pointWeights']]:
  file=source/Path(spec['url']).name;assert hashlib.sha256(file.read_bytes()).hexdigest()==spec['sha256'],id+' weight mismatch'
 assert (source/(id+'-rigged.glb')).exists()
def version_urls(value):
 if isinstance(value,str):return value.replace('/motion/rigs/','/motion/rigs-anatomy-v3/')
 if isinstance(value,list):return [version_urls(v) for v in value]
 if isinstance(value,dict):return {k:version_urls(v) for k,v in value.items()}
 return value
for file in source.iterdir():
 if file.suffix in ['.bin','.glb']:shutil.copy2(file,rigs/file.name)
 elif file.suffix=='.json':(rigs/file.name).write_text(json.dumps(version_urls(json.loads(file.read_text()))),encoding='utf8')
runtime=(work/'motion-rig.js').read_text();assert "fetch('/motion/rigs/index.json')" in runtime
(release/'motion-rig.js').write_text(runtime.replace("fetch('/motion/rigs/index.json')","fetch('/motion/rigs-anatomy-v3/index.json')"),encoding='utf8')
shutil.copy2(work/'world.js',release/'world.js')
manifest={str(file.relative_to(release)).replace('\\','/'):hashlib.sha256(file.read_bytes()).hexdigest() for file in release.rglob('*') if file.is_file() and file.name!='release-manifest.json'}
(release/'release-manifest.json').write_text(json.dumps(manifest,indent=2));print('Prepared',len(manifest),'versioned release files. Active exhibition unchanged.')

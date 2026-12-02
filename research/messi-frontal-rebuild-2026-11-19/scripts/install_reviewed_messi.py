"""Install only the reviewed Messi dynamic assets, preserving a reversible backup."""
from pathlib import Path
import argparse, copy, datetime, hashlib, json, shutil

BASE = Path(__file__).resolve().parent.parent
ROOT = Path('D:/codingclassfinal/ballondor').resolve()
STAGE = BASE / 'public'
parser = argparse.ArgumentParser()
parser.add_argument('--install', action='store_true')
args = parser.parse_args()
report = json.loads((BASE / 'proof/motion-verification.json').read_text())
assert report['passed']
source_dirs = [Path('motion/neutral-v2/lionel-messi'), Path('motion/museum-v3/lionel-messi')]
files = [p for folder in source_dirs for p in sorted((STAGE / folder).iterdir()) if p.is_file()]
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
old_index_path = ROOT / 'public/motion/neutral-v2/index.json'
old_index = json.loads(old_index_path.read_text())
new_index = copy.deepcopy(old_index)
entry = new_index['items']['lionel-messi']
entry.update({
    'approved': True,
    'neutralSHA256': sha(STAGE / 'motion/neutral-v2/lionel-messi/neutral.glb'),
    'anatomyRevision': '2026-11-19 frontal-neutral rebuild',
    'reconstruction': 'Fresh frontal photograph to Meshy T-pose; independent pelvis-calibrated rig',
    'referenceUrl': 'https://prtimes.jp/main/html/rd/p/000001084.000001355.html',
})
for player in old_index['items']:
    if player != 'lionel-messi':
        assert new_index['items'][player] == old_index['items'][player]
assert all((ROOT / 'public' / p.relative_to(STAGE)).resolve().is_relative_to(ROOT) for p in files)
plan = {'assetCount': len(files), 'bytes': sum(p.stat().st_size for p in files),
        'files': [str(p.relative_to(STAGE)) for p in files], 'indexEntry': entry}
(STAGE / 'motion/neutral-v2/index.json').write_text(json.dumps(new_index, indent=2))
if not args.install:
    print(json.dumps(plan, indent=2))
    raise SystemExit(0)

stamp = datetime.datetime.now().strftime('%Y%m%d-%H%M%S')
backup = ROOT / 'work' / ('messi-frontal-backup-' + stamp)
backup.mkdir(parents=True, exist_ok=False)
manifest = []
for source in files:
    rel = Path('public') / source.relative_to(STAGE)
    dest = ROOT / rel
    previous = sha(dest) if dest.exists() else None
    if dest.exists():
        saved = backup / rel
        saved.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(dest, saved)
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source, dest)
    assert sha(dest) == sha(source)
    manifest.append({'file': rel.as_posix(), 'previousSHA256': previous, 'installedSHA256': sha(dest)})
saved_index = backup / 'public/motion/neutral-v2/index.json'
saved_index.parent.mkdir(parents=True, exist_ok=True)
shutil.copy2(old_index_path, saved_index)
old_index_path.write_text(json.dumps(new_index, indent=2))
assert json.loads(old_index_path.read_text()) == new_index
research = ROOT / 'research/messi-frontal-rebuild-2026-11-19'
research.mkdir(parents=True, exist_ok=True)
for name in ['README.md', 'proof/motion-verification.json', 'proof/conversion.json',
             'references/messi-studio-2012.jpg', 'source/meshy-tpose-unbound.glb',
             'source/meshy-pelvis-corrected-rig.glb']:
    target = research / name
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(BASE / name, target)
for folder in ['scripts', 'proof/new-neutral', 'proof/movement']:
    shutil.copytree(BASE / folder, research / folder, dirs_exist_ok=True)
result = {'installed': True, 'backup': str(backup), 'research': str(research), 'assets': manifest,
          'onlyChangedIndexPlayer': 'lionel-messi', 'runtimeAndLayoutFilesChanged': False}
(backup / 'install-manifest.json').write_text(json.dumps(result, indent=2))
(BASE / 'proof/install-manifest.json').write_text(json.dumps(result, indent=2))
print(json.dumps({k: v for k, v in result.items() if k != 'assets'}, indent=2))

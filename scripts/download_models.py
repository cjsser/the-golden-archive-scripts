"""Download public checkpoints to this project; never alters the global Python environment.

Run: python scripts/download_models.py
The CLIP checkpoint may be copied from the user's previous workshop to avoid a duplicate download.
Every successful file is hashed. Partial downloads are never presented as ready models.
"""
from pathlib import Path
import argparse, concurrent.futures, hashlib, json, shutil, time
import requests

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / 'models'
SPECS = {
    'qwen3-0.6b': {'repo':'Qwen/Qwen3-0.6B', 'license':'Apache-2.0',
        'files':['config.json','generation_config.json','tokenizer.json','tokenizer_config.json','model.safetensors'],
        'description':'Optional local English archive-guide language model. Non-thinking generation grounded in supplied player facts; never the player themselves.'},
    'yolo11x-seg': {'repo':'Ultralytics/YOLO11', 'license':'AGPL-3.0',
        'files':['yolo11x-seg.pt'],
        'description':'High-accuracy X variant of the YOLO11 instance-segmentation family. CPU batch preprocessing; not claimed globally best.'},
    'depth-anything-v2-small': {'repo':'depth-anything/Depth-Anything-V2-Small-hf', 'license':'Apache-2.0',
        'files':['config.json','preprocessor_config.json','model.safetensors'],
        'description':'CPU-compatible relative monocular depth. Output is a 2.5D relief, not complete human geometry.'},
    'multilingual-e5-small': {'repo':'intfloat/multilingual-e5-small', 'license':'MIT',
        'files':['config.json','tokenizer.json','tokenizer_config.json','special_tokens_map.json','model.safetensors'],
        'description':'100-language semantic search of names, facts and media metadata, including Chinese.'},
    'clip-vit-base-patch32': {'repo':'openai/clip-vit-base-patch32', 'license':'MIT',
        'files':['config.json','merges.txt','preprocessor_config.json','special_tokens_map.json','tokenizer_config.json','tokenizer.json','vocab.json','pytorch_model.bin'],
        'description':'Local image-text embeddings and zero-shot visual tags. English vision prompts; multilingual metadata handled by E5.'},
}

def sha256(path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for part in iter(lambda:f.read(1024*1024),b''): h.update(part)
    return h.hexdigest()

def download(url, destination):
    destination.parent.mkdir(parents=True,exist_ok=True)
    if destination.exists() and destination.stat().st_size > 20:
        return {'file':str(destination.relative_to(ROOT)).replace('\\','/'),'bytes':destination.stat().st_size,'sha256':sha256(destination),'source':url}
    partial = destination.with_suffix(destination.suffix+'.part')
    for attempt in range(4):
        try:
            with requests.get(url,stream=True,timeout=(30,90),headers={'User-Agent':'BallonDorResearchArchive/1.0'}) as response:
                response.raise_for_status()
                expected=int(response.headers.get('Content-Length',0))
                with partial.open('wb') as f:
                    for chunk in response.iter_content(1024*1024):
                        if chunk: f.write(chunk)
                if expected and partial.stat().st_size != expected: raise IOError('Incomplete content length')
            partial.replace(destination)
            print('Downloaded',destination.name,destination.stat().st_size,flush=True)
            return {'file':str(destination.relative_to(ROOT)).replace('\\','/'),'bytes':destination.stat().st_size,'sha256':sha256(destination),'source':url}
        except Exception:
            if attempt==3: raise
            time.sleep(2*(attempt+1))

def main():
    parser=argparse.ArgumentParser(); parser.add_argument('--only',nargs='*',choices=list(SPECS)); parser.add_argument('--reuse-clip',default='D:/codingclassfinal/codingclass/workshop3/models/clip-vit-base-patch32')
    args=parser.parse_args(); MODELS.mkdir(parents=True,exist_ok=True)
    manifest={'createdAt':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'device':'cpu','models':{}}
    if (MODELS/'manifest.json').exists(): manifest=json.loads((MODELS/'manifest.json').read_text('utf-8'))
    selected=args.only or [name for name in SPECS if name!='qwen3-0.6b']
    for name in selected:
        spec=SPECS[name]; target=MODELS/name; target.mkdir(exist_ok=True)
        if name=='clip-vit-base-patch32':
            previous=Path(args.reuse_clip)
            for filename in spec['files']:
                if (previous/filename).is_file() and not (target/filename).exists(): shutil.copy2(previous/filename,target/filename)
        jobs=[]
        with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
            for filename in spec['files']:
                url=f"https://huggingface.co/{spec['repo']}/resolve/main/{filename}"
                jobs.append(pool.submit(download,url,target/filename))
            completed=[]; errors=[]
            for job in jobs:
                try: completed.append(job.result())
                except Exception as e: errors.append(str(e))
        manifest['models'][name]={**spec,'files':completed,'status':'ready' if not errors else 'error','errors':errors,'downloadedAt':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime())}
        (MODELS/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),'utf-8')
        print(name,manifest['models'][name]['status'],flush=True)
    if any(manifest['models'][n]['status']!='ready' for n in selected): raise SystemExit(1)

if __name__=='__main__': main()

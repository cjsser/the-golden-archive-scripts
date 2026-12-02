"""Actual local ML: segmentation, image/text embeddings and relative-depth reliefs.

All models are loaded from the project, with local_files_only=True where supported.
Analysis never identifies an unknown person: the supplied archive labels own the identity.
"""
from pathlib import Path
import gc, hashlib, json, os, re, struct, threading, time
import numpy as np
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]
PUBLIC=ROOT/'public'; OUTPUT=PUBLIC/'analysis'; MODELS=ROOT/'models'
os.environ.setdefault('YOLO_CONFIG_DIR',str(ROOT/'ml'/'runtime'))
os.environ.setdefault('HF_HUB_OFFLINE','1')
os.environ.setdefault('TOKENIZERS_PARALLELISM','false')
LOCK=threading.RLock()
_CACHE={}
GEOMETRY_NOTICE='A visible-surface relief inferred from one photograph, not a complete human scan. The back side and metric scale are unknown.'
QUERY_GLOSSARY={'巴黎圣日耳曼':'Paris Saint-Germain','皇家马德里':'Real Madrid','巴塞罗那':'Barcelona','克里斯蒂亚诺':'Cristiano','阿根廷':'Argentina','葡萄牙':'Portugal','西班牙':'Spain','守门员':'goalkeeper','门将':'goalkeeper','金球奖':'Ballon d Or','颁奖':'award ceremony','奖杯':'trophy','足球':'football','射门':'shooting','盘带':'dribbling','巴西':'Brazil','法国':'France','德国':'Germany'}
LABELS=[
 ('portrait','a close-up portrait photograph of a football player','人物肖像'),
 ('football match','a football player playing soccer on the pitch','足球比赛'),
 ('trophy','a person holding a golden Ballon d Or football trophy','金球奖 奖杯'),
 ('award ceremony','a formal football award ceremony on stage','颁奖典礼'),
 ('celebration','a football player celebrating a goal with arms raised','进球庆祝'),
 ('dribbling','a soccer player dribbling a ball','带球 突破'),
 ('shooting','a soccer player kicking a ball towards the goal','射门'),
 ('goalkeeper','a soccer goalkeeper catching a ball','守门员 扑救'),
 ('interview','a football player talking into a microphone at an interview','采访'),
 ('team','a group photograph of a football team','球队 合影'),
 ('black and white','a vintage black and white photograph of a footballer','黑白 历史'),
 ('red jersey','a football player in a red jersey','红色 球衣'),
 ('blue jersey','a football player in a blue jersey','蓝色 球衣'),
 ('white jersey','a football player in a white jersey','白色 球衣'),
 ('striped jersey','a football player in a striped jersey','条纹 球衣'),
]

def timestamp(): return time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime())

def atomic_json(path,value):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_suffix(path.suffix+'.tmp')
    tmp.write_text(json.dumps(value,ensure_ascii=False,indent=2),'utf-8')
    tmp.replace(path)

def file_hash(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        for b in iter(lambda:f.read(1024*1024),b''): h.update(b)
    return h.hexdigest()

def local_media(url):
    """Only allow archive media within public/media; never arbitrary user paths."""
    from urllib.parse import unquote,urlsplit
    if not isinstance(url,str) or urlsplit(url).scheme or urlsplit(url).netloc: raise ValueError('Local media URL required')
    path=(PUBLIC/unquote(url.split('?')[0]).lstrip('/')).resolve()
    media=(PUBLIC/'media').resolve()
    if not path.is_relative_to(media) or not path.is_file(): raise ValueError('Image must exist inside public/media')
    if path.suffix.lower() not in {'.jpg','.jpeg','.png','.webp','.bmp'}: raise ValueError('Unsupported image type')
    return path

def archive():
    path=ROOT/'data'/'archive.json'
    result=json.loads(path.read_text('utf-8-sig')) if path.exists() else {'players':[]}
    imported=ROOT/'data'/'imports.json'
    if imported.exists():
        by_id={p['id']:p for p in result.get('players',[])}
        for asset in json.loads(imported.read_text('utf-8-sig')):
            if isinstance(asset,dict) and asset.get('playerId') in by_id:
                field={'audio':'audio','video':'videos','model':'models'}.get(asset.get('kind'),'images')
                by_id[asset['playerId']].setdefault(field,[]).append(asset)
    return result

def assets():
    seen=set()
    for player in archive().get('players',[]):
        candidates=list(player.get('images',[]))
        portrait=player.get('portrait')
        if isinstance(portrait,str):
            source=player.get('portraitAsset')
            if not isinstance(source,dict): source=next((a for a in candidates if isinstance(a,dict) and a.get('url')==portrait),None)
            candidates.insert(0,source or {'id':player['id']+'_portrait','url':portrait,'title':player.get('nameZh',player.get('name',''))+' portrait','kind':'portrait'})
        elif isinstance(portrait,dict): candidates.insert(0,portrait)
        for i,asset in enumerate(candidates):
            if not isinstance(asset,dict): continue
            url=asset.get('url','')
            if not url or url in seen: continue
            try: path=local_media(url)
            except (ValueError,OSError): continue
            seen.add(url)
            yield player,dict(asset,id=asset.get('id') or f"{player['id']}_{i}"),path

def model(name):
    if name in _CACHE: return _CACHE[name]
    import torch
    torch.set_num_threads(min(6,os.cpu_count() or 4))
    if name=='yolo':
        from ultralytics import YOLO
        value=YOLO(str(MODELS/'yolo11x-seg'/'yolo11x-seg.pt'))
    elif name=='depth':
        from transformers import AutoImageProcessor,AutoModelForDepthEstimation
        path=MODELS/'depth-anything-v2-small'
        value=(AutoModelForDepthEstimation.from_pretrained(path,local_files_only=True).eval(),AutoImageProcessor.from_pretrained(path,local_files_only=True))
    elif name=='e5':
        from transformers import AutoModel,AutoTokenizer
        path=MODELS/'multilingual-e5-small'
        value=(AutoModel.from_pretrained(path,local_files_only=True).eval(),AutoTokenizer.from_pretrained(path,local_files_only=True))
    elif name=='clip':
        from transformers import CLIPModel,CLIPProcessor
        path=MODELS/'clip-vit-base-patch32'
        value=(CLIPModel.from_pretrained(path,local_files_only=True).eval(),CLIPProcessor.from_pretrained(path,local_files_only=True))
    else: raise ValueError('Unknown model')
    _CACHE[name]=value
    return value

def unload(*names):
    for name in names: _CACHE.pop(name,None)
    gc.collect()

def e5_vectors(texts,kind='passage'):
    import torch
    m,t=model('e5'); vectors=[]
    for start in range(0,len(texts),8):
        batch=t([kind+': '+str(s) for s in texts[start:start+8]],max_length=384,padding=True,truncation=True,return_tensors='pt')
        with torch.inference_mode():
            states=m(**batch).last_hidden_state
            mask=batch['attention_mask'].unsqueeze(-1)
            pooled=(states*mask).sum(1)/mask.sum(1).clamp(min=1)
            pooled=torch.nn.functional.normalize(pooled,p=2,dim=1)
        vectors.extend(pooled.numpy())
    return np.asarray(vectors,dtype=np.float32)

def clip_vectors(images=None,texts=None):
    import torch
    m,p=model('clip')
    inputs=p(images=images,return_tensors='pt') if images is not None else p(text=texts,padding=True,truncation=True,return_tensors='pt')
    with torch.inference_mode():
        value=m.get_image_features(**inputs) if images is not None else m.get_text_features(**inputs)
        if not isinstance(value,torch.Tensor): value=value.pooler_output
        value=torch.nn.functional.normalize(value,p=2,dim=-1)
    return value.numpy()

def segment(image,subject_point=None):
    import cv2
    width,height=image.size
    result=model('yolo').predict(image,imgsz=640,conf=.18,device='cpu',verbose=False,retina_masks=True)[0]
    detections=[]; selected=None; best=-1
    for i,box in enumerate(result.boxes):
        cls=int(box.cls.item()); confidence=float(box.conf.item()); coords=box.xyxyn[0].cpu().tolist()
        label=result.names[cls]
        record={'label':label,'classId':cls,'confidence':round(confidence,5),'box':[round(float(v),6) for v in coords]}
        if result.masks is not None and i<len(result.masks.xyn):
            polygon=result.masks.xyn[i]
            # Keep normalized true instance contour, bounded for the browser.
            step=max(1,len(polygon)//180)
            record['polygon']=[[round(float(x),5),round(float(y),5)] for x,y in polygon[::step]]
        detections.append(record)
        area=max(0,coords[2]-coords[0])*max(0,coords[3]-coords[1])
        centrality=1-abs((coords[0]+coords[2])/2-.5)
        score=area*confidence*centrality
        if subject_point is not None and label=='person':
            sx,sy=map(float,subject_point)
            if not (0<=sx<=1 and 0<=sy<=1): raise ValueError('subjectPoint must be normalized coordinates')
            inside=coords[0]<=sx<=coords[2] and coords[1]<=sy<=coords[3]
            if not inside: continue
            distance=((coords[0]+coords[2])/2-sx)**2+((coords[1]+coords[3])/2-sy)**2
            score=10-distance+confidence*.01
            if result.masks is not None:
                candidate=result.masks.data[i]
                my=min(candidate.shape[0]-1,int(sy*candidate.shape[0]));mx=min(candidate.shape[1]-1,int(sx*candidate.shape[1]))
                if float(candidate[my,mx])>.5: score+=100
        if label=='person' and score>best and result.masks is not None:
            best=score; selected=i
    if subject_point is not None and selected is None:
        raise ValueError('No detected person contains the curator subjectPoint; manual review required')
    if selected is not None:
        mask=result.masks.data[selected].cpu().numpy()
        mask=cv2.resize(mask,(width,height),interpolation=cv2.INTER_NEAREST)>.5
    else: mask=np.ones((height,width),dtype=bool)
    return detections,mask,selected is not None

def depth_map(image):
    import torch
    m,p=model('depth')
    inputs=p(images=image,return_tensors='pt')
    with torch.inference_mode():
        predicted=m(**inputs).predicted_depth
        values=torch.nn.functional.interpolate(predicted.unsqueeze(1),size=(image.height,image.width),mode='bicubic',align_corners=False)[0,0].numpy()
    lo,hi=np.percentile(values,[1,99])
    return np.clip((values-lo)/max(hi-lo,1e-6),0,1)

def relief_mesh(image,depth,mask,max_side=180):
    """Project the visible image into a relative-depth surface; no invented back side."""
    import cv2
    ratio=min(1,max_side/max(image.size)); w=max(2,round(image.width*ratio)); h=max(2,round(image.height*ratio))
    rgb=np.asarray(image.resize((w,h),Image.Resampling.LANCZOS))
    d=cv2.resize(depth,(w,h)); m=cv2.resize(mask.astype(np.uint8),(w,h),interpolation=cv2.INTER_NEAREST)>0
    yy,xx=np.mgrid[0:h,0:w]
    chosen=np.flatnonzero(m.ravel()); lookup=np.full(w*h,-1,np.int32); lookup[chosen]=np.arange(len(chosen))
    scale=3/max(1,h-1)
    positions=np.stack([(xx-(w-1)/2)*scale,((h-1)/2-yy)*scale,(d-.5)*.8],axis=-1).reshape(-1,3)[chosen].astype('<f4')
    colors=rgb.reshape(-1,3)[chosen]
    if len(positions):
        positions[:,:2]-=(positions[:,:2].max(0)+positions[:,:2].min(0))/2
    top=(yy[:-1,:-1]*w+xx[:-1,:-1]).ravel()
    quads=np.stack([top,top+w,top+1,top+w+1],axis=-1)
    idx=lookup[quads]; valid=(idx>=0).all(1); idx=idx[valid]
    faces=np.concatenate([idx[:,[0,1,2]],idx[:,[2,1,3]]],axis=0).astype('<u4')
    # Drop edges across strong relative-depth discontinuities.
    if len(faces):
        z=positions[faces,2]
        faces=faces[(z.max(1)-z.min(1))<.16]
    return positions,colors,faces

def write_ply(path,positions,colors,faces):
    header=('ply\nformat binary_little_endian 1.0\ncomment Ballon dOr archive - inferred 2.5D relative-depth relief; not a complete 3D person\n'
      f'element vertex {len(positions)}\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\n'
      f'element face {len(faces)}\nproperty list uchar uint vertex_indices\nend_header\n')
    vertices=np.empty(len(positions),dtype=[('p','<f4',(3,)),('c','u1',(3,))]);vertices['p']=positions;vertices['c']=colors
    triangles=np.empty(len(faces),dtype=[('n','u1'),('i','<u4',(3,))]);triangles['n']=3;triangles['i']=faces
    with path.open('wb') as f:f.write(header.encode('ascii'));f.write(vertices.tobytes());f.write(triangles.tobytes())

def write_glb(path,positions,colors,faces):
    if not len(faces): return False
    # glTF 2.0 self-contained colored surface, readable in Blender and Three.js.
    normals=np.zeros_like(positions)
    triangles=positions[faces]; n=np.cross(triangles[:,1]-triangles[:,0],triangles[:,2]-triangles[:,0])
    for i in range(3):np.add.at(normals,faces[:,i],n)
    normals/=np.maximum(np.linalg.norm(normals,axis=1,keepdims=True),1e-10)
    blobs=[positions.astype('<f4').tobytes(),normals.astype('<f4').tobytes(),(colors.astype('<f4')/255).tobytes(),faces.astype('<u4').tobytes()]
    chunks=[];views=[];offset=0
    for i,blob in enumerate(blobs):
        views.append({'buffer':0,'byteOffset':offset,'byteLength':len(blob),'target':34963 if i==3 else 34962})
        blob+=b'\0'*((-len(blob))%4);chunks.append(blob);offset+=len(blob)
    data=b''.join(chunks)
    doc={'asset':{'version':'2.0','generator':'Ballon dOr / Depth Anything V2 relative-depth relief'},'scene':0,'scenes':[{'nodes':[0]}],
      'nodes':[{'mesh':0,'name':'Inferred_2_5D_Relief_Not_Full_Human'}],
      'meshes':[{'primitives':[{'attributes':{'POSITION':0,'NORMAL':1,'COLOR_0':2},'indices':3,'material':0}]}],
      'materials':[{'name':'Photographic surface','doubleSided':True,'pbrMetallicRoughness':{'metallicFactor':0.05,'roughnessFactor':.8}}],
      'buffers':[{'byteLength':len(data)}],'bufferViews':views,
      'accessors':[
       {'bufferView':0,'componentType':5126,'count':len(positions),'type':'VEC3','min':positions.min(0).tolist(),'max':positions.max(0).tolist()},
       {'bufferView':1,'componentType':5126,'count':len(positions),'type':'VEC3'},
       {'bufferView':2,'componentType':5126,'count':len(positions),'type':'VEC3'},
       {'bufferView':3,'componentType':5125,'count':int(faces.size),'type':'SCALAR'}],
      'extras':{'method':'single-image relative monocular depth','limitation':'Only visible surface. Depth is inferred, not metric. Not a full body scan.'}}
    js=json.dumps(doc,separators=(',',':')).encode();js+=b' '*((-len(js))%4)
    length=12+8+len(js)+8+len(data)
    with path.open('wb') as f:f.write(struct.pack('<4sII',b'glTF',2,length));f.write(struct.pack('<I4s',len(js),b'JSON'));f.write(js);f.write(struct.pack('<I4s',len(data),b'BIN\0'));f.write(data)
    return True

def analyze_image(asset,player_id,with_depth=True):
    path=local_media(asset['url']);asset_id=re.sub(r'[^a-zA-Z0-9_-]','_',asset['id'])[:110]
    destination=OUTPUT/asset_id;destination.mkdir(parents=True,exist_ok=True)
    with Image.open(path) as source:
        source.load();image=source.convert('RGB'); image.thumbnail((1600,1600),Image.Resampling.LANCZOS)
    subject_point=asset.get('subjectPoint')
    start=time.time();detections,mask,isolated=segment(image,subject_point)
    # White alpha mask for mask review and a transparent photographic cutout.
    alpha=(mask*255).astype('uint8');Image.fromarray(alpha).save(destination/'mask.png')
    cutout=image.convert('RGBA');cutout.putalpha(Image.fromarray(alpha));cutout.save(destination/'cutout.png')
    prefix=f'/analysis/{asset_id}/'
    record={'id':asset['id'],'playerId':player_id,'url':asset['url'],'width':image.width,'height':image.height,'sourceSha256':file_hash(path),
      'detections':detections,'maskUrl':prefix+'mask.png','cutoutUrl':prefix+'cutout.png','personIsolated':isolated,
      'maskMethod':'YOLO11x-seg largest central person' if isolated else 'No person instance detected; full frame retained',
      'status':'analyzed','analyzedAt':timestamp(),'models':['yolo11x-seg']}
    if subject_point is not None:
        record.update({'subjectPoint':subject_point,'maskMethod':'YOLO11x-seg instance selected using curator-annotated subjectPoint; not face identification'})
    if with_depth:
        depth=depth_map(image)
        Image.fromarray((depth*65535).astype('uint16')).save(destination/'depth.png')
        positions,colors,faces=relief_mesh(image,depth,mask)
        write_ply(destination/'relief.ply',positions,colors,faces)
        glb_ok=write_glb(destination/'relief.glb',positions,colors,faces)
        step=max(1,len(positions)//10000)
        points={'positions':np.round(positions[::step],4).ravel().tolist(),'colors':np.round(colors[::step].astype(float)/255,3).ravel().tolist(),'type':'relative-depth-2.5d','count':len(positions[::step])}
        (destination/'points.json').write_text(json.dumps(points,separators=(',',':')),'utf-8')
        record.update({'depthUrl':prefix+'depth.png','reliefUrl':prefix+('relief.glb' if glb_ok else 'relief.ply'),'plyUrl':prefix+'relief.ply','pointsUrl':prefix+'points.json',
          'geometryType':'2.5D relative-depth relief','geometryNotice':GEOMETRY_NOTICE,
          'vertices':len(positions),'triangles':len(faces),'models':['yolo11x-seg','depth-anything-v2-small']})
    record['processingSeconds']=round(time.time()-start,2)
    return record

def build_search_index(with_clip=True):
    OUTPUT.mkdir(parents=True,exist_ok=True)
    index_path=OUTPUT/'index.json'
    analysis=json.loads(index_path.read_text('utf-8')) if index_path.exists() else {'meta':{},'items':{},'players':{},'errors':[]}
    for record in analysis.get('items',{}).values():
        if record.get('geometryType')=='2.5D relative-depth relief': record['geometryNotice']=GEOMETRY_NOTICE
    rows=[];texts=[]
    for player in archive().get('players',[]):
        text=' '.join(str(player.get(k,'')) for k in ['name','nameZh','country','years','clubs','bio','story','position','aliases'])
        rows.append({'playerId':player['id'],'assetId':None,'text':text});texts.append(text)
        # Audio and video are not passed to image models; their supplied metadata
        # and transcripts still belong in cross-media natural-language retrieval.
        for field in ['audio','videos','models']:
            for asset in player.get(field,[]):
                if not isinstance(asset,dict) or not asset.get('id'): continue
                text=' '.join(str(x) for x in [player.get('name',''),player.get('nameZh',''),asset.get('title',''),asset.get('year',''),asset.get('kind',field),asset.get('description',''),asset.get('transcript','')])
                rows.append({'playerId':player['id'],'assetId':asset['id'],'url':asset.get('url'),'kind':asset.get('kind',field),'text':text});texts.append(text)
    image_entries=list(assets())
    if with_clip and image_entries:
        label_vecs=clip_vectors(texts=[x[1] for x in LABELS]);image_vectors=[];image_rows=[]
        for start in range(0,len(image_entries),8):
            batch=image_entries[start:start+8];images=[]
            for _,_,path in batch:
                with Image.open(path) as im:images.append(im.convert('RGB').copy())
            vectors=clip_vectors(images=images);similarities=vectors@label_vecs.T
            for (player,asset,_),vec,scores in zip(batch,vectors,similarities):
                best=np.argsort(scores)[::-1][:4]
                tags=[{'label':LABELS[i][0],'labelZh':LABELS[i][2],'score':round(float(scores[i]),5),'similarity':round(float(scores[i]),5),'scoreType':'cosine similarity'} for i in best]
                if asset['id'] in analysis.get('items',{}):analysis['items'][asset['id']]['visualTags']=tags
                # Lower-ranked visual guesses are not historical facts. Including
                # all four guesses caused multilingual role queries to retrieve
                # unrelated portraits, so only the leading visual label is indexed.
                text=' '.join([player.get('nameZh',''),player.get('name',''),str(asset.get('year','')),asset.get('title',''),asset.get('kind',''),player.get('country',''),player.get('bio',''),'Visual model label: '+tags[0]['label']])
                rows.append({'playerId':player['id'],'assetId':asset['id'],'url':asset['url'],'text':text});texts.append(text)
                image_vectors.append(vec);image_rows.append({'playerId':player['id'],'assetId':asset['id'],'url':asset['url']})
            print(f'CLIP embedded {min(start+8,len(image_entries))}/{len(image_entries)}',flush=True)
        np.save(OUTPUT/'image-embeddings.npy',np.asarray(image_vectors,dtype=np.float32))
        atomic_json(OUTPUT/'image-search.json',image_rows)
        unload('clip')
    atomic_json(index_path,analysis)
    if rows:
        vectors=e5_vectors(texts)
        np.save(OUTPUT/'text-embeddings.npy',vectors)
        atomic_json(OUTPUT/'text-search.json',rows)
    return {'documents':len(rows),'images':len(image_entries),'model':'intfloat/multilingual-e5-small','updatedAt':timestamp()}

def search(query,limit=24):
    """Return ranked players/assets; semantic cosine scores are not probabilities.

    Raises RuntimeError when the real embedding index/model is unavailable so a caller
    can explicitly label its separate keyword fallback. Never pretends fallback is ML.
    """
    query=str(query).strip()[:500]
    if not query:return []
    path=OUTPUT/'text-search.json';matrix=OUTPUT/'text-embeddings.npy'
    if not path.exists() or not matrix.exists():raise RuntimeError('Semantic index is not built yet')
    with LOCK:
        rows=json.loads(path.read_text('utf-8'));vectors=np.load(matrix,allow_pickle=False)
        expanded=query
        # Domain glossary bridges very short Chinese queries after the archive's
        # presentation was translated to English; E5 still encodes arbitrary text.
        for source,target in sorted(QUERY_GLOSSARY.items(),key=lambda x:-len(x[0])):expanded=expanded.replace(source,' '+target+' ')
        expanded=' '.join(expanded.split())
        vector=e5_vectors([expanded],'query')[0];scores=vectors@vector
        if len(rows)!=len(scores):raise RuntimeError('Semantic index incomplete; rebuild required')
        ranked=[]
        for i in np.argsort(scores)[::-1][:max(1,min(int(limit),100))]:
            row=rows[int(i)];ranked.append({k:v for k,v in row.items() if k!='text'}|{'score':round(float(scores[i]),5),'source':'multilingual-e5','scoreType':'cosine similarity','effectiveQuery':expanded})
        return ranked

def status():
    manifest=MODELS/'manifest.json';index=OUTPUT/'index.json'
    return {'modelManifest':json.loads(manifest.read_text('utf-8')) if manifest.exists() else {},
      'analysis':json.loads(index.read_text('utf-8')).get('meta',{}) if index.exists() else {},
      'semanticReady':(OUTPUT/'text-embeddings.npy').exists() and (OUTPUT/'text-search.json').exists()}

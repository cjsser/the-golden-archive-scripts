"""Local, dependency-free exhibition server. Run: python server.py"""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse, parse_qs, unquote
import argparse, base64, json, mimetypes, os, re, threading, time, unicodedata, uuid
import urllib.request

ROOT = Path(__file__).resolve().parent
PUBLIC = ROOT / 'public'
LOCK = threading.RLock()
STAGE = {'selectedPlayer': None, 'mode': 'solid', 'decade': 'all', 'rotation': 0, 'updatedAt': time.time()}

def read_json(path, fallback):
    try:
        return json.loads(Path(path).read_text(encoding='utf-8-sig'))
    except (OSError, ValueError):
        return fallback

def archive():
    data = read_json(ROOT/'data/archive.json', {'meta':{},'players':[]})
    imports = read_json(ROOT/'data/imports.json', [])
    by_id = {p['id']:p for p in data['players']}
    for asset in imports:
        if asset.get('playerId') in by_id:
            player = by_id[asset['playerId']]
            player.setdefault({'audio':'audio','video':'videos','model':'models'}.get(asset['kind'],'images'),[]).append(asset)
    return data

def normalize(text):
    return ''.join(c for c in unicodedata.normalize('NFKD',str(text)).lower() if not unicodedata.combining(c))

def search(query, limit=48):
    data = archive(); q = normalize(query.strip())
    if not q: return {'players':data['players'][:limit], 'method':'archive','query':query}
    aliases = {'messi':'梅西','ronaldo':'罗纳尔多','cr7':'克里斯蒂亚诺','c罗':'克里斯蒂亚诺','小罗':'罗纳尔迪尼奥','大罗':'罗纳尔多','real madrid':'皇家马德里','barcelona':'巴塞罗那','goalkeeper':'雅辛','门将':'雅辛','守门员':'雅辛','left foot':'左脚','左脚':'梅西 里瓦尔多 斯托伊奇科夫','巴萨':'巴塞罗那','皇马':'皇家马德里'}
    extra = aliases.get(q,'').split()
    ranked = []
    for p in data['players']:
        hay = normalize(' '.join(str(p.get(k,'')) for k in ['name','nameZh','country','years','clubs','bio','story','tags']))
        score = (10 if q in hay else 0) + sum(4 for a in extra if normalize(a) in hay)
        for token in re.split(r'\s+',q):
            if token and token in hay: score += 1
        if score: ranked.append((score,p))
    method = 'metadata'
    # The optional ML engine is loaded only when needed, never for serving the UI.
    strong_exact=any(q in normalize(' '.join(str(p.get(k,'')) for k in ['name','nameZh','country','years','clubs'])) for _,p in ranked)
    if len(ranked)<3 and not strong_exact:
        try:
            from ml.engine import search as semantic_search
            ids = {p['id']:p for p in data['players']}
            existing = {p['id'] for _,p in ranked}
            for hit in semantic_search(query, limit=min(limit,16)):
                pid = hit.get('playerId')
                if pid in ids and pid not in existing:
                    ranked.append((float(hit.get('score',0)),ids[pid])); existing.add(pid)
            method = 'metadata + semantic'
        except Exception:
            pass
    ranked.sort(key=lambda item:item[0],reverse=True)
    return {'players':[p for _,p in ranked[:limit]],'method':method,'query':query}

def answer_question(player_id, question):
    player = next((p for p in archive()['players'] if p['id']==player_id),None)
    if not player: raise ValueError('Please select a person from the archive.')
    if not isinstance(question,str) or not question.strip() or len(question)>2000: raise ValueError('Please enter a question of 1–2000 characters.')
    name=player['name']; years=', '.join(map(str,player['years']))
    facts=f"{name} represents {player['country']} in the award records. His Ballon d’Or winning years are {years}.\n"
    awards='; '.join(f"{a['year']}: {a['club']}" for a in player.get('awards',[]))
    q=question.lower()
    if any(x in q for x in ['俱乐部','club','球队','效力']): reply=f"The clubs recorded for {name} in his winning years:\n{awards}.\n\n"+player.get('bio','')
    elif any(x in q for x in ['童年','家庭','小时候','child','成长','羁绊']):
        reply=player.get('childhood') or f"This archive has not yet collected reliable details of {name}’s childhood and family life. I cannot invent memories on his behalf.\n\nThe documented story here is: {player.get('story','')}\n\nFollow the sources below, or ask about his winning years and clubs."
    elif any(x in q for x in ['未来','以后','将来','老了','多年','future']):
        reply=f"The future belongs to imagination, not to a prediction attributed to {name}. What this exhibition can preserve is his documented journey:\n\n{player.get('story','')}\n\nWe can discuss how those experiences shape a footballer’s development."
    elif any(x in q for x in ['技术','技巧','防守','进攻','进球','训练','踢球','technique','skill','training','defend','attack','goal']):
        reply=f"The record for {name} says: {player.get('bio','')}\n\nA general way to study match footage is to look at scanning before receiving the ball, body orientation, first touch and movement off the ball. These are analytical suggestions from the guide, not a quotation or personal lesson from {name}."
    elif any(x in q for x in ['哪年','次数','几个','多少','year','award','winning','journey','ballon','获奖','历程']):
        reply=facts+f"He received the award {len(player['years'])} time(s). His clubs in those winning years: {awards}.\n\n"+player.get('story',player.get('bio',''))
    else: reply=facts+'\n'+player.get('story',player.get('bio',''))+'\n\nYou can ask about his winning journey or clubs, or explore the original photographs and recordings.'
    mode='sourced-archive'
    model_used=None
    # An optional explicitly configured OpenAI-compatible server can enrich dialogue.
    endpoint=os.getenv('BALLON_CHAT_URL','').strip()
    if endpoint:
        try:
            context=json.dumps({k:player.get(k) for k in ['name','nameZh','country','years','awards','bio','story','childhood','sources']},ensure_ascii=False)
            payload={'model':os.getenv('BALLON_CHAT_MODEL','local-model'),'messages':[{'role':'system','content':'You are the archive guide for a Ballon d’Or exhibition, not the player. Answer only from the records below, clearly separating facts and imagination. Say when evidence is missing. Never invent quotations, childhood details or personal positions. Always answer in English. Records: '+context},{'role':'user','content':question}],'temperature':0.3,'max_tokens':700}
            req=urllib.request.Request(endpoint,data=json.dumps(payload).encode(),headers={'Content-Type':'application/json','Authorization':'Bearer '+os.getenv('BALLON_CHAT_KEY','local')})
            with urllib.request.urlopen(req,timeout=35) as response:
                reply=json.load(response)['choices'][0]['message']['content']; mode='grounded-language-model'
        except Exception:
            mode='sourced-archive-fallback'
    elif not any(word in q for word in ['year','club','how many','award','ballon','winning','child','family','future','born']):
        try:
            from ml.dialogue import ready, generate_result
            if ready():
                generated=generate_result(player,question)
                reply=generated['text'];mode=generated['method'];model_used=generated.get('model')
        except Exception:
            mode='sourced-archive-fallback'
    return {'answer':reply,'playerId':player_id,'mode':mode,'model':model_used,'speaker':('AI archive guide' if model_used else 'Archive guide')+' · not the player speaking','sources':player.get('sources',[player.get('source')]),'originalAudio':player.get('audio',[]),'syntheticVoice':False}

class Handler(SimpleHTTPRequestHandler):
    server_version='BallonArchive/1.0'
    def __init__(self,*args,**kwargs): super().__init__(*args,directory=str(PUBLIC),**kwargs)
    def log_message(self,fmt,*args):
        if str(args[1] if len(args)>1 else '') not in ('200','206','304'): super().log_message(fmt,*args)
    def end_headers(self):
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Cache-Control','no-cache')
        super().end_headers()
    def send_json(self,value,status=200):
        raw=json.dumps(value,ensure_ascii=False).encode('utf-8'); self.send_response(status)
        self.send_header('Content-Type','application/json; charset=utf-8'); self.send_header('Content-Length',str(len(raw))); self.end_headers(); self.wfile.write(raw)
    def allowed_host(self):
        return self.headers.get('Host','').split(':')[0] in ('127.0.0.1','localhost','[::1]')
    def do_GET(self):
        if not self.allowed_host(): return self.send_json({'error':'Local access only'},403)
        u=urlparse(self.path); qs=parse_qs(u.query)
        try:
            if u.path=='/api/archive': return self.send_json(archive())
            if u.path=='/api/analysis': return self.send_json(read_json(PUBLIC/'analysis/index.json',{'meta':{},'items':{},'players':{}}))
            if u.path=='/api/stage': return self.send_json(STAGE)
            if u.path=='/api/search': return self.send_json(search(qs.get('q',[''])[0][:500]))
            if u.path=='/api/status':
                data=archive(); players=data['players']; analysis=read_json(PUBLIC/'analysis/index.json',{})
                return self.send_json({'ok':True,'players':len(players),'awards':sum(len(p['years']) for p in players),'images':sum(len(p.get('images',[])) for p in players),'videos':sum(len(p.get('videos',[])) for p in players),'audio':sum(len(p.get('audio',[])) for p in players),'analysis':len(analysis.get('items',{})),'modelMeta':analysis.get('meta',{}),'blender':read_json(ROOT/'research/blender-status.json',{}),'chatMode':'configured' if os.getenv('BALLON_CHAT_URL') else 'sourced-archive'})
            if u.path.startswith('/api/'): return self.send_json({'error':'Unknown endpoint'},404)
            return super().do_GET()
        except (BrokenPipeError,ConnectionResetError): pass
        except Exception as ex: self.send_json({'error':str(ex)},500)
    def do_POST(self):
        if not self.allowed_host(): return self.send_json({'error':'Local access only'},403)
        origin=self.headers.get('Origin')
        if origin and origin not in (f'http://127.0.0.1:{self.server.server_port}',f'http://localhost:{self.server.server_port}'):
            return self.send_json({'error':'Cross-origin writes are not allowed'},403)
        try:
            length=int(self.headers.get('Content-Length','0'))
            if length<1 or length>72*1024*1024: return self.send_json({'error':'Empty or oversized request body'},413)
            body=json.loads(self.rfile.read(length)); path=urlparse(self.path).path
            if path=='/api/chat': return self.send_json(answer_question(body.get('playerId'),body.get('question')))
            if path=='/api/stage':
                with LOCK:
                    if 'selectedPlayer' in body:
                        if body['selectedPlayer'] not in {p['id'] for p in archive()['players']}: raise ValueError('Unknown person')
                        STAGE['selectedPlayer']=body['selectedPlayer']
                    if 'mode' in body:
                        if body['mode'] not in ['solid','points']: raise ValueError('Invalid display mode')
                        STAGE['mode']=body['mode']
                    if 'decade' in body:
                        if str(body['decade']) not in ['all']+[str(x) for x in range(1950,2030,10)]: raise ValueError('Invalid decade')
                        STAGE['decade']=body['decade']
                    if 'rotation' in body: STAGE['rotation']=max(-10000,min(10000,float(body['rotation'])))
                    STAGE['updatedAt']=time.time()
                return self.send_json(STAGE)
            if path=='/api/import': return self.send_json(self.import_asset(body),201)
            return self.send_json({'error':'Unknown endpoint'},404)
        except (ValueError,TypeError,KeyError) as ex: self.send_json({'error':str(ex)},400)
        except (BrokenPipeError,ConnectionResetError): pass
        except Exception as ex: self.send_json({'error':str(ex)},500)
    def import_asset(self,body):
        pid=body['playerId']
        if pid not in {p['id'] for p in archive()['players']}: raise ValueError('Select a person in the archive')
        kind=body.get('kind','portrait')
        if kind not in ['portrait','award','club','video','audio','model']: raise ValueError('Invalid asset type')
        suffix=Path(str(body.get('filename',''))).suffix.lower()
        accepted={'portrait':['.jpg','.jpeg','.png','.webp'],'award':['.jpg','.jpeg','.png','.webp'],'club':['.jpg','.jpeg','.png','.webp'],'video':['.mp4','.webm'],'audio':['.mp3','.wav','.ogg','.m4a'],'model':['.glb','.ply']}
        if suffix not in accepted[kind]: raise ValueError('The file type does not match the asset category')
        raw=base64.b64decode(body['content'],validate=True)
        if not raw or len(raw)>50*1024*1024: raise ValueError('The maximum file size is 50MB')
        if kind in ['portrait','award','club']:
            import io
            from PIL import Image
            with Image.open(io.BytesIO(raw)) as image: image.verify()
        year=body.get('year')
        if year:
            year=int(year)
            if year<1850 or year>2100: raise ValueError('Invalid year')
        aid='import-'+uuid.uuid4().hex[:16]; dest=PUBLIC/'media/imports'/f'{aid}{suffix}'
        asset={'id':aid,'playerId':pid,'url':f'/media/imports/{aid}{suffix}','title':str(body.get('title',body['filename']))[:200],'kind':kind,'year':year,'source':str(body.get('source','Provided locally by the user'))[:2000],'license':str(body.get('license','User-provided; usage rights unverified'))[:300],'author':'User-provided','status':'local','importedAt':time.time()}
        with LOCK:
            dest.parent.mkdir(parents=True,exist_ok=True); dest.write_bytes(raw)
            imports=read_json(ROOT/'data/imports.json',[]); imports.append(asset)
            (ROOT/'data/imports.json').write_text(json.dumps(imports,ensure_ascii=False,indent=2),encoding='utf-8')
        return {'asset':asset,'message':'Imported into the local archive. Run incremental analysis to generate machine readings.'}
    def translate_path(self,path):
        clean=unquote(urlparse(path).path)
        if clean.startswith('/vendor/three/'):
            base=(ROOT/'node_modules/three').resolve(); target=(base/clean[len('/vendor/three/'):]).resolve()
            return str(target if target.is_relative_to(base) else PUBLIC/'not-found')
        return super().translate_path(path)
    def send_head(self):
        path=Path(self.translate_path(self.path))
        if path.is_dir() and not (path/'index.html').exists(): self.send_error(404); return None
        if not path.is_file(): return super().send_head()
        size=path.stat().st_size; range_header=self.headers.get('Range')
        if range_header:
            match=re.fullmatch(r'bytes=(\d*)-(\d*)',range_header)
            if not match: self.send_error(416); return None
            start=int(match[1]) if match[1] else max(0,size-int(match[2] or 0)); end=min(size-1,int(match[2])) if match[2] and match[1] else size-1
            if start>=size or start>end:
                self.send_response(416); self.send_header('Content-Range',f'bytes */{size}'); self.end_headers(); return None
            self.send_response(206); self.send_header('Content-Type',mimetypes.guess_type(path)[0] or 'application/octet-stream'); self.send_header('Content-Range',f'bytes {start}-{end}/{size}'); self.send_header('Content-Length',str(end-start+1)); self.send_header('Accept-Ranges','bytes'); self.end_headers()
            self._range=(start,end); return path.open('rb')
        self._range=None
        return super().send_head()
    def copyfile(self,source,outputfile):
        if getattr(self,'_range',None):
            start,end=self._range; source.seek(start); remaining=end-start+1
            while remaining:
                chunk=source.read(min(65536,remaining))
                if not chunk: break
                outputfile.write(chunk); remaining-=len(chunk)
        else: super().copyfile(source,outputfile)

if __name__=='__main__':
    parser=argparse.ArgumentParser(); parser.add_argument('--port',type=int,default=8765); args=parser.parse_args()
    server=ThreadingHTTPServer(('127.0.0.1',args.port),Handler)
    print(f'Ballon d’Or local exhibition: http://127.0.0.1:{args.port}',flush=True)
    try: server.serve_forever()
    except KeyboardInterrupt: server.server_close()

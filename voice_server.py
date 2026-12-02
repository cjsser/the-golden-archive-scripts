"""Loopback-only companion: proxy grounded chat, then optionally reconstruct voice.

POST /api/chat accepts exactly playerId + question, never answer text or paths.
The existing archive server at 127.0.0.1:8765 owns all factual answer generation.
"""
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
import argparse, hashlib, importlib.util, json, mimetypes, re, threading, time
import urllib.error, urllib.request

ORIGINS={'http://127.0.0.1:8765','http://localhost:8765'}
SERVICE='ballon-local-voice-companion-v1'
LABEL='AI-generated voice reconstruction — not an original recording or statement'
CHAT_LOCK=threading.Lock()

def load_runtime(project, runtime_dir=None):
    location=Path(runtime_dir).resolve() if runtime_dir else project/'ml/voice_reconstruction'
    file=location/'service.py'
    if not file.is_file(): raise RuntimeError('Install the voice reconstruction runtime first.')
    spec=importlib.util.spec_from_file_location('ballon_voice_runtime',file)
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    return module,location

def make_handler(project,runtime,runtime_dir,port):
    audio_root=(project/'public/media/generated-voice').resolve()
    allowed_hosts={f'127.0.0.1:{port}',f'localhost:{port}'}

    class Handler(BaseHTTPRequestHandler):
        server_version='BallonVoice/1.0'

        def log_message(self,format,*args):
            # Request payloads, generated text and file paths are never logged.
            print('[voice]',format%args,flush=True)

        def origin(self): return self.headers.get('Origin')

        def allowed(self,require_origin=False):
            if self.headers.get('Host','').lower() not in allowed_hosts:return False
            origin=self.origin()
            return origin in ORIGINS if require_origin else origin is None or origin in ORIGINS

        def respond_headers(self,code,ctype,size,extra=None):
            self.send_response(code)
            self.send_header('Content-Type',ctype)
            self.send_header('Content-Length',str(size))
            self.send_header('Cache-Control','no-store')
            self.send_header('X-Content-Type-Options','nosniff')
            self.send_header('Cross-Origin-Resource-Policy','cross-origin')
            if self.origin() in ORIGINS:
                self.send_header('Access-Control-Allow-Origin',self.origin())
                self.send_header('Vary','Origin')
            for k,v in (extra or {}).items():self.send_header(k,v)
            self.end_headers()

        def send_json(self,payload,status=200):
            data=json.dumps(payload,ensure_ascii=False).encode('utf-8')
            self.respond_headers(status,'application/json; charset=utf-8',len(data))
            self.wfile.write(data)

        def do_OPTIONS(self):
            if not self.allowed(require_origin=True):return self.send_json({'error':'Origin not permitted.'},403)
            if urlsplit(self.path).path!='/api/chat':return self.send_json({'error':'Not found.'},404)
            self.respond_headers(204,'text/plain',0,{'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600'})

        def do_GET(self):
            if not self.allowed():return self.send_json({'error':'Local origin required.'},403)
            path=urlsplit(self.path).path
            if path=='/api/status':
                try:count=len(runtime.eligible_references(project))
                except (OSError,ValueError,KeyError):count=0
                installed=(runtime_dir/'models/openvoice-v2/checkpoint.pth').is_file()
                return self.send_json({'service':SERVICE,'status':'ready' if installed else 'model_unavailable','ready':installed and count>0,'modelInstalled':installed,'model':'myshell-ai/OpenVoiceV2','referenceCount':count,'busy':CHAT_LOCK.locked(),'upstream':'http://127.0.0.1:8765','voiceMode':'experimental_voice_reconstruction','label':LABEL,'voiceSimilarityVerified':False,'fallback':'Archive guide voice · not the player'})
            match=re.fullmatch(r'/media/generated-voice/([0-9a-f]{32})\.wav',path)
            if not match:return self.send_json({'error':'Not found.'},404)
            file=(audio_root/(match.group(1)+'.wav')).resolve()
            if not file.is_relative_to(audio_root) or not file.is_file():return self.send_json({'error':'Audio not found.'},404)
            size=file.stat().st_size
            range_header=self.headers.get('Range')
            start,end=0,size-1
            if range_header:
                selected=re.fullmatch(r'bytes=(\d+)-(\d*)',range_header)
                if not selected:return self.send_json({'error':'Invalid range.'},416)
                start=int(selected.group(1));end=min(size-1,int(selected.group(2))) if selected.group(2) else size-1
                if start>end or start>=size:return self.send_json({'error':'Invalid range.'},416)
            extra={'Accept-Ranges':'bytes'}
            if range_header:extra['Content-Range']=f'bytes {start}-{end}/{size}'
            self.respond_headers(206 if range_header else 200,'audio/wav',end-start+1,extra)
            with file.open('rb') as stream:
                stream.seek(start);remaining=end-start+1
                while remaining:
                    chunk=stream.read(min(65536,remaining))
                    if not chunk:break
                    self.wfile.write(chunk);remaining-=len(chunk)

        def do_POST(self):
            if not self.allowed(require_origin=True):return self.send_json({'error':'Only the local archive UI may request generated speech.'},403)
            if urlsplit(self.path).path!='/api/chat':return self.send_json({'error':'Not found.'},404)
            if self.headers.get('Content-Type','').split(';',1)[0].strip().lower()!='application/json':return self.send_json({'error':'JSON content type required.'},415)
            try:
                length=int(self.headers.get('Content-Length','0'))
                if length<1 or length>8192:raise ValueError()
                body=json.loads(self.rfile.read(length))
                if not isinstance(body,dict) or set(body)!={'playerId','question'}:raise ValueError()
                player=body['playerId'];question=body['question']
                if not isinstance(player,str) or not re.fullmatch(r'[a-z0-9-]{1,80}',player):raise ValueError()
                if not isinstance(question,str) or not 1<=len(question.strip())<=1600:raise ValueError()
            except (ValueError,UnicodeError):return self.send_json({'error':'Expected only a valid playerId and a question of 1–1600 characters.'},400)
            if not CHAT_LOCK.acquire(blocking=False):return self.send_json({'error':'The local voice worker is busy. Please try again shortly.','fallback':'archive_guide'},429)
            try:
                request=urllib.request.Request('http://127.0.0.1:8765/api/chat',data=json.dumps({'playerId':player,'question':question}).encode('utf-8'),headers={'Content-Type':'application/json'},method='POST')
                try:
                    # Explicitly bypass proxy environment variables for loopback.
                    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
                    with opener.open(request,timeout=180) as upstream:
                        raw=upstream.read(2_000_001)
                    if len(raw)>2_000_000:raise ValueError('Oversized upstream response')
                    result=json.loads(raw)
                    if not isinstance(result,dict) or not isinstance(result.get('answer'),str):raise ValueError('No grounded answer')
                    if result.get('playerId')!=player:raise ValueError('Player mismatch')
                except (OSError,ValueError,urllib.error.URLError):
                    return self.send_json({'error':'The archive guide service is unavailable. Open the main archive and try again.','fallback':'archive_guide'},502)
                try:
                    voice=runtime.render_reply(player,result['answer'],project)
                except Exception:
                    voice=runtime.fallback('Local voice reconstruction is unavailable. The written archive answer remains available.')
                if voice.get('status')=='ready':
                    voice['label']=LABEL
                    voice['audioUrl']=f'http://127.0.0.1:{port}'+voice['url']
                    result['audioUrl']=voice['audioUrl']
                result['voice']=voice
                result['syntheticVoice']=bool(voice.get('synthetic'))
                result['voiceService']=SERVICE
                return self.send_json(result)
            except Exception:
                return self.send_json({'error':'The local voice service could not finish this request.','fallback':'archive_guide'},500)
            finally:CHAT_LOCK.release()

    return Handler

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--project',default=str(Path(__file__).resolve().parent));parser.add_argument('--port',type=int,default=8770);parser.add_argument('--runtime-dir')
    args=parser.parse_args();project=Path(args.project).resolve()
    if not (project/'data/archive.json').is_file():raise SystemExit('Archive project not found.')
    runtime,directory=load_runtime(project,args.runtime_dir)
    handler=make_handler(project,runtime,directory,args.port)
    server=ThreadingHTTPServer(('127.0.0.1',args.port),handler)
    server.daemon_threads=True
    print(f'{SERVICE} http://127.0.0.1:{args.port} (existing archive server unchanged)',flush=True)
    server.serve_forever()

if __name__=='__main__':main()

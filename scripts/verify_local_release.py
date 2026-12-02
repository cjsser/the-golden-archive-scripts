"""File integrity and in-process HTTP handler checks, without network sockets."""
from pathlib import Path
import io,json,sys,re,subprocess,datetime,concurrent.futures
from types import SimpleNamespace
from PIL import Image
import imageio_ffmpeg
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import server
checks=[]
def check(name,ok,detail=None):
    checks.append(dict(name=name,passed=bool(ok),detail=detail))
    if not ok: raise AssertionError(name+': '+str(detail))
class LocalRequest:
    def __init__(self,raw):self.incoming=io.BytesIO(raw);self.outgoing=io.BytesIO()
    def makefile(self,*args,**kwargs):return self.incoming
    def sendall(self,raw):self.outgoing.write(raw)
def request(path,body=None,headers=None):
    payload=b'' if body is None else json.dumps(body).encode()
    fields={'Host':'127.0.0.1:8765',**(headers or {})}
    if body is not None:fields.update({'Content-Type':'application/json','Content-Length':str(len(payload))})
    raw=(('GET' if body is None else 'POST')+' '+path+' HTTP/1.0\r\n'+''.join(f'{k}: {v}\r\n' for k,v in fields.items())+'\r\n').encode()+payload
    stream=LocalRequest(raw)
    server.Handler(stream,('127.0.0.1',12345),SimpleNamespace(server_port=8765,server_name='localhost'))
    head,content=stream.outgoing.getvalue().split(b'\r\n\r\n',1)
    return int(head.split()[1]),content
def main():
    archive=server.archive();players=archive['players']
    check('48 winners / 70 award records / no 2020 winner',len(players)==48 and sum(len(p['years']) for p in players)==70 and all(2020 not in p['years'] for p in players))
    media=[a for p in players for key in ['images','videos','audio'] for a in p.get(key,[]) if a.get('url')]
    check('All archive media paths exist',all((ROOT/'public'/a['url'].lstrip('/')).is_file() for a in media),len(media))
    images=[a for p in players for a in p.get('images',[])]
    for a in images:
        with Image.open(ROOT/'public'/a['url'].lstrip('/')) as image:image.verify()
    check('Every photograph decodes',True,len(images))
    index=server.read_json(ROOT/'public/analysis/index.json',{})
    for aid,item in index['items'].items():
        for field in ['maskUrl','cutoutUrl','depthUrl','reliefUrl','pointsUrl','plyUrl']:
            if item.get(field):check('Analysis file '+aid+'/'+field,(ROOT/'public'/item[field].lstrip('/')).is_file())
        for box in item.get('detections',[]):check('Normalised detection '+aid,all(0<=float(x)<=1 for x in box['box']) and 0<=box['confidence']<=1)
    for url in ['/','/app.js','/world.js','/scene-framing.js','/night.css','/models/sculptures/index.json','/api/archive','/api/analysis','/api/status']:
        status,raw=request(url);check('In-process handler '+url,status==200 and len(raw)>0)
    status,raw=request('/models/trophy.glb',headers={'Range':'bytes=0-31'})
    check('Handler supports binary byte ranges',status==206 and len(raw)==32 and raw[:4]==b'glTF')
    check('Handler rejects impossible byte range',request('/models/trophy.glb',headers={'Range':'bytes=9999999999-'})[0]==416)
    check('Handler rejects foreign Host',request('/api/status',headers={'Host':'example.com'})[0]==403)
    check('Handler rejects cross-origin writes',request('/api/stage',{'mode':'points'},{'Origin':'https://example.com'})[0]==403)
    check('Handler rejects invalid stage mode',request('/api/stage',{'mode':'unknown'})[0]==400)
    check('Handler rejects invalid upload type',request('/api/import',{'playerId':'lionel-messi','kind':'portrait','filename':'bad.html','content':'aGVsbG8='})[0]==400)
    status,raw=request('/api/chat',{'playerId':'lionel-messi','question':'Which clubs did he represent in his winning years?'})
    reply=json.loads(raw);check('Sourced English guide response',status==200 and reply['sources'] and 'Barcelona' in reply['answer'] and not re.search('[\u4e00-\u9fff]',reply['answer']))
    check('English visible application files',all(not re.search('[\u4e00-\u9fff]',(ROOT/'public'/f).read_text('utf8')) for f in ['app.js','world.js','index.html']))
    clips=[a for p in players for key in ['videos','audio'] for a in p.get(key,[])]
    executable=imageio_ffmpeg.get_ffmpeg_exe()
    def decode(a):
        result=subprocess.run([executable,'-v','error','-xerror','-i',str(ROOT/'public'/a['url'].lstrip('/')),'-f','null','-'],capture_output=True,timeout=90,creationflags=subprocess.CREATE_NO_WINDOW)
        return a['id'],result.returncode,result.stderr.decode('utf8','replace')[-500:]
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        for aid,code,error in pool.map(decode,clips):check('Full local recording decode '+aid,code==0,error or None)
    report={'checkedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'scope':'Local files, full media decode and in-process HTTP handler. No sockets, native browser playback or Blender MCP transport exercised.','checks':checks,'passed':sum(c['passed'] for c in checks),'total':len(checks)}
    (ROOT/'research/local-release-verification.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
    print(json.dumps({k:report[k] for k in ['checkedAt','scope','passed','total']}))
if __name__=='__main__':main()

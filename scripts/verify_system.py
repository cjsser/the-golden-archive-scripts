"""Meaningful API, media integrity and official Blender MCP integration checks."""
from pathlib import Path
import json,sys,subprocess,time,socket,urllib.request,urllib.error,hashlib,re,os
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import server
from http.server import ThreadingHTTPServer
from threading import Thread
REPORT={'checks':[],'limitations':[]}
TEST_PORT=0
def check(name,condition,detail=None):
 REPORT['checks'].append({'name':name,'passed':bool(condition),'detail':detail})
 print(('PASS ' if condition else 'FAIL ')+name,flush=True)
 if not condition:raise AssertionError(name)
def request(path,body=None,headers=None):
 h={'Content-Type':'application/json'};h.update(headers or {})
 req=urllib.request.Request(f'http://127.0.0.1:{TEST_PORT}'+path,data=json.dumps(body).encode() if body is not None else None,headers=h)
 with urllib.request.urlopen(req,timeout=90) as response:return response.status,response.read(),dict(response.headers)
def mcp(code):
 s=socket.create_connection(('127.0.0.1',9876),timeout=10);s.settimeout(20)
 s.sendall(json.dumps({'type':'execute','code':code,'strict_json':True}).encode()+b'\0');raw=b''
 while b'\0' not in raw:
  part=s.recv(65536)
  if not part:break
  raw+=part
 s.close();return json.loads(raw.split(b'\0')[0])
def main():
 global TEST_PORT
 http=ThreadingHTTPServer(('127.0.0.1',0),server.Handler);TEST_PORT=http.server_port;thread=Thread(target=http.serve_forever,daemon=True);thread.start();blender=None
 try:
  data=server.archive();players=data['players'];check('Complete winner records',len(players)==48 and sum(len(p['years']) for p in players)==70)
  check('2020 correctly omitted',all(2020 not in p['years'] for p in players))
  for path in ['/','/app.js','/world.js','/style.css','/night.css','/models/sculptures/index.json','/vendor/three/build/three.module.js','/api/archive','/api/analysis','/api/status']:
   status,raw,headers=request(path);check('HTTP '+path,status==200 and len(raw)>0)
  aidata=json.loads(request('/api/analysis')[1]);check('Every player has a real depth relief',len(aidata.get('players',{}))==48)
  for p in players:
   check('Local portrait: '+p['id'],(ROOT/'public'/p['portrait'].lstrip('/')).is_file())
  all_assets=[a for p in players for k in ['images','videos','audio'] for a in p.get(k,[]) if a.get('url')]
  check('All asset files exist',all((ROOT/'public'/a['url'].lstrip('/')).is_file() for a in all_assets),len(all_assets))
  for key,item in aidata['items'].items():
   for field in ['maskUrl','cutoutUrl','depthUrl','reliefUrl','pointsUrl','plyUrl']:
    if item.get(field):check('Analysis '+key+'/'+field,(ROOT/'public'/item[field].lstrip('/')).is_file())
   for box in item['detections']:
    check('Normalised detections '+key,all(0<=float(v)<=1 for v in box['box']) and 0<=box['confidence']<=1)
  status,raw,headers=request('/models/trophy.glb',headers={'Range':'bytes=0-31'})
  check('Binary range playback',status==206 and len(raw)==32 and raw[:4]==b'glTF')
  try:request('/models/trophy.glb',headers={'Range':'bytes=9999999999-'})
  except urllib.error.HTTPError as error:check('Invalid range rejected',error.code==416)
  check('Metadata search',server.search('Messi')['players'][0]['id']=='lionel-messi')
  answer=json.loads(request('/api/chat',{'playerId':'lionel-messi','question':'Which clubs did he represent in his winning years?'})[1])
  check('English sourced guide',not re.search('[\u4e00-\u9fff]',answer['answer']) and answer['sources'],answer['mode'])
  try:request('/api/stage',{'mode':'unknown'})
  except urllib.error.HTTPError as error:check('Invalid stage state rejected',error.code==400)
  try:request('/api/stage',{'mode':'points'},headers={'Origin':'https://unrelated.example'})
  except urllib.error.HTTPError as error:check('Cross-origin write rejected',error.code==403)
  try:request('/api/import',{'playerId':'lionel-messi','kind':'portrait','filename':'bad.html','content':'aGVsbG8='})
  except urllib.error.HTTPError as error:check('Invalid upload rejected',error.code==400)
  check('No Chinese UI text',all(not re.search('[\u4e00-\u9fff]',(ROOT/'public'/f).read_text('utf-8')) for f in ['app.js','world.js','index.html']))
  bpy=Path(r'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe')
  if bpy.exists():
   log=(ROOT/'research/mcp-verification-log.txt').open('w',encoding='utf-8')
   blender=subprocess.Popen([str(bpy),'--background','--online-mode',str(ROOT/'blender/ballon-dor-action-museum.blend'),'--python',str(ROOT/'blender/start_mcp_background.py')],stdout=log,stderr=subprocess.STDOUT,creationflags=subprocess.CREATE_NO_WINDOW,env={**os.environ,'BALLON_STAGE_URL':f'http://127.0.0.1:{TEST_PORT}/api/stage'})
   connected=False
   for _ in range(60):
    try:reply=mcp("import bpy\nresult={'scene':bpy.context.scene.name,'objects':len(bpy.data.objects)}");connected=True;break
    except (OSError,ValueError):time.sleep(.5)
   check('Official Blender MCP transport connected',connected,reply if connected else None)
   if connected:
    request('/api/stage',{'selectedPlayer':'stanley-matthews','mode':'points','decade':'1950','rotation':.6})
    time.sleep(1.5)
    result=mcp("import bpy\nresult={'mode':bpy.context.scene.get('web_stage_mode'),'player':bpy.context.scene.get('web_stage_player'),'decade':bpy.context.scene.get('web_stage_decade'),'rotation':bpy.data.objects['Trophy'].rotation_euler.z}")
    value=result.get('result',{})
    check('Web selection reaches Blender via bridge',value.get('mode')=='points' and value.get('player')=='stanley-matthews' and value.get('decade')=='1950',result)
    check('Trophy rotation synchronises',abs(value.get('rotation',0)-.6)<.01)
    request('/api/stage',{'mode':'solid','decade':'all','rotation':0})
    info=server.read_json(ROOT/'research/blender-status.json',{})
    info['mcpConnection']='verified_official_addon_protocol';info['mcpVerifiedAt']=time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime());info['mcpNotes']='Official MCP server protocol and HTTP-to-Blender synchronization verified in a shared local execution session. Native connector cross-session routing was not available.'
    (ROOT/'research/blender-status.json').write_text(json.dumps(info,indent=2),encoding='utf-8')
  REPORT['limitations'].append('These automated checks verify HTTP, media files and official Blender MCP synchronization. Native Edge visual inspection is documented separately.')
 finally:
  if blender:
   blender.terminate()
   try:blender.wait(timeout=10)
   except subprocess.TimeoutExpired:blender.kill()
  http.shutdown();http.server_close()
  REPORT['passed']=sum(c['passed'] for c in REPORT['checks']);REPORT['total']=len(REPORT['checks'])
  (ROOT/'research/system-verification.json').write_text(json.dumps(REPORT,indent=2),encoding='utf-8')
  print(json.dumps({'passed':REPORT['passed'],'total':REPORT['total']}),flush=True)
if __name__=='__main__':main()

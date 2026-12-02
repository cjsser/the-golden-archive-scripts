"""Prepare/retrieve Meshy reconstruction jobs; paid submissions are explicit.

Source API: https://docs.meshy.ai/en/api/image-to-3d
Default invocation only writes a reviewable source-image manifest.
"""
from pathlib import Path
import argparse,base64,json,os,time,urllib.request,urllib.error
ROOT=Path(__file__).resolve().parents[1];API='https://api.meshy.ai/openapi/v1/image-to-3d'
def read(path,default):
 try:return json.loads(path.read_text('utf-8-sig'))
 except (OSError,ValueError):return default
def save(path,data):
 path.parent.mkdir(parents=True,exist_ok=True);tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(data,ensure_ascii=False,indent=2),'utf-8');tmp.replace(path)
def config():
 value=read(ROOT/'config.local.json',{})
 return os.getenv('MESHY_API_KEY') or value.get('meshyApiKey')
def request(key,path='',body=None):
 req=urllib.request.Request(API+path,data=json.dumps(body).encode() if body is not None else None,headers={'Authorization':'Bearer '+key,'Content-Type':'application/json'})
 with urllib.request.urlopen(req,timeout=60) as r:return json.load(r)
def prepare():
 archive=read(ROOT/'data/archive.json',{'players':[]});analysis=read(ROOT/'public/analysis/index.json',{'items':{}});jobs=[]
 for player in archive['players']:
  candidates=[(a,analysis['items'].get(a['id'])) for a in player.get('images',[])]
  candidates=[(a,item) for a,item in candidates if item and item.get('cutoutUrl')]
  candidates.sort(key=lambda pair:0 if pair[0].get('kind')=='club' else 1)
  if not candidates:continue
  source,item=candidates[0]
  jobs.append({'playerId':player['id'],'name':player['name'],'inputFile':str(ROOT/'public'/item['cutoutUrl'].lstrip('/')),'inputKind':source['kind'],'imageYear':source.get('year'),'source':source['source'],'licence':source.get('license'),'note':'Single-view inference. Hidden anatomy, kit and rear surfaces are generated, not historically verified. Portrait inputs cannot establish an authentic playing pose.','request':{'ai_model':'meshy-7.1','geometry_resolution':'4k','enable_pbr':True,'should_remesh':True,'target_polycount':100000,'should_texture':True,'target_formats':['glb']}})
 save(ROOT/'data/meshy-prepared-jobs.json',{'status':'prepared_not_submitted','requires':'Configured API credentials and an explicit credit budget before submission.','jobs':jobs})
 return jobs
def main():
 parser=argparse.ArgumentParser();parser.add_argument('--submit',action='store_true');parser.add_argument('--retrieve',action='store_true');parser.add_argument('--player');parser.add_argument('--max-jobs',type=int,default=1);parser.add_argument('--allow-credit-use',action='store_true');args=parser.parse_args()
 jobs=prepare();print(f'Prepared {len(jobs)} source records. No generation request has been sent.')
 if not args.submit and not args.retrieve:return
 key=config()
 if not key:raise SystemExit('Configure MESHY_API_KEY locally or meshyApiKey in config.local.json. Do not paste keys in chat.')
 task_path=ROOT/'data/meshy-tasks.json';tasks=read(task_path,[])
 if args.submit:
  if not args.allow_credit_use:raise SystemExit('Paid submission requires --allow-credit-use and an agreed account credit budget.')
  if not 1<=args.max_jobs<=48:raise SystemExit('--max-jobs must be between 1 and 48.')
  selected=[j for j in jobs if (not args.player or j['playerId']==args.player) and not any(t['playerId']==j['playerId'] for t in tasks)]
  if not selected:raise SystemExit('No new matching jobs. Existing task IDs are preserved to avoid duplicate charges.')
  for job in selected[:args.max_jobs]:
   payload=dict(job['request']);payload['image_url']='data:image/png;base64,'+base64.b64encode(Path(job['inputFile']).read_bytes()).decode()
   response=request(key,body=payload);task={'playerId':job['playerId'],'taskId':response['result'],'source':job['source'],'status':'SUBMITTED','submittedAt':time.time()};tasks.append(task);save(task_path,tasks);print('Submitted',job['playerId'],task['taskId'])
 if args.retrieve:
  for task in tasks:
   if args.player and task['playerId']!=args.player:continue
   if task.get('localFile'):continue
   response=request(key,'/'+task['taskId']);task['status']=response['status'];task['progress']=response.get('progress');save(task_path,tasks);print(task['playerId'],task['status'],task.get('progress'))
   if response['status']!='SUCCEEDED':continue
   url=response.get('model_urls',{}).get('glb')
   if not url or not url.startswith('https://'):raise RuntimeError('No valid HTTPS GLB in completed task.')
   folder=ROOT/'public/models/reconstructions';folder.mkdir(parents=True,exist_ok=True);destination=folder/(task['playerId']+'.glb')
   with urllib.request.urlopen(url,timeout=120) as stream:raw=stream.read(150*1024*1024)
   if raw[:4]!=b'glTF':raise RuntimeError('Downloaded result is not a GLB model.')
   destination.write_bytes(raw);task['localFile']=str(destination);save(task_path,tasks)
   imports=read(ROOT/'data/imports.json',[]);asset={'id':'meshy-'+task['taskId'],'playerId':task['playerId'],'url':'/models/reconstructions/'+destination.name,'title':'AI-inferred sculpture — '+task['playerId'].replace('-',' ').title(),'kind':'model','source':task['source'],'license':'AI-generated output; source-image and service terms apply','author':'Meshy image-to-3D inference','status':'ready','note':'Generated reconstruction, not an authentic 3D scan. Review identity, kit and hidden surfaces before exhibiting.'}
   if not any(a['id']==asset['id'] for a in imports):imports.append(asset);save(ROOT/'data/imports.json',imports)
   print('Saved local model',destination)
if __name__=='__main__':main()

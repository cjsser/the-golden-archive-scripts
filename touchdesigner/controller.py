import json,time,urllib.request
from pathlib import Path
BASE='/project1/golden_archive_detection'
ROOT=Path('D:/codingclassfinal/ballondor')
rows=json.loads((ROOT/'touchdesigner/source-map.json').read_text(encoding='utf-8'))['items']
items={r['playerId']:r for r in rows}
last_player=None
last_poll=0
def apply(player_id):
 global last_player
 base=op(BASE);row=items[player_id]
 for name,key in [('source','sourceFile'),('detections','detectionFile'),('mask','maskFile'),('depth','depthFile')]:
  base.op(name).par.file=row[key]
  base.op(name).par.reloadpulse.pulse()
  base.op(name).cook(force=True)
 metadata=base.op('metadata');metadata.clear();metadata.appendRow(['FIELD','VALUE'])
 for key,value in [('Player',row['name']),('Photograph',row['assetId']),('Date',row['date'] or 'Not independently verified'),('Detector','Precomputed YOLO11x-seg; not face recognition'),('Mask',row['maskMethod']),('Depth',row['depthMethod']),('Source',row['sourceUrl']),('SHA-256',row['sourceSha256'])]:metadata.appendRow([key,str(value)])
 table=base.op('boxes');table.clear();table.appendRow(['label','confidence','x1','y1','x2','y2'])
 for d in row['detections']:table.appendRow([d['label'],round(d['confidence'],4),*d['box']])
 last_player=player_id;base.store('source_asset_id',row['assetId'])
def tick():
 global last_poll
 base=op(BASE)
 if base.par.Followmuseum and time.monotonic()-last_poll>1:
  last_poll=time.monotonic()
  try:
   with urllib.request.urlopen('http://127.0.0.1:8765/api/stage',timeout=.12) as response:state=json.loads(response.read(8192))
   if state.get('selectedPlayer') in items:base.par.Player=state['selectedPlayer']
  except Exception:pass
 player_id=base.par.Player.eval()
 if player_id!=last_player:apply(player_id)
 base.op('view').par.index=base.par.Viewmode.menuIndex

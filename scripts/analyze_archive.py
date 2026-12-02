"""Incremental actual local inference. Run after collect_archive.py and download_models.py."""
from pathlib import Path
import argparse,json,sys,time,traceback
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
from ml import engine

def main():
    p=argparse.ArgumentParser();p.add_argument('--limit',type=int,default=0);p.add_argument('--force',action='store_true');p.add_argument('--no-depth',action='store_true');p.add_argument('--no-search',action='store_true');p.add_argument('--search-only',action='store_true');p.add_argument('--player');p.add_argument('--max-per-player',type=int,default=0)
    args=p.parse_args();out=engine.OUTPUT;out.mkdir(parents=True,exist_ok=True);path=out/'index.json'
    index=json.loads(path.read_text('utf-8')) if path.exists() else {'meta':{},'items':{},'players':{},'errors':[]}
    index.setdefault('players',{});index.setdefault('errors',[])
    manifest=engine.MODELS/'manifest.json'
    provenance=json.loads(manifest.read_text('utf-8')) if manifest.exists() else {}
    index['meta'].update({'modelManifest':'/api/models','models':provenance.get('models',{}),'device':'CPU','detectionModel':'YOLO11x-seg','depthModel':'Depth Anything V2 Small','depthType':'relative; not metric','geometryType':'2.5D visible-surface relief','startedAt':engine.timestamp()})
    engine.atomic_json(path,index)
    count=0;counts={}
    if not args.search_only:
        for player,asset,source in engine.assets():
            if args.player and player['id']!=args.player:continue
            if args.max_per_player and counts.get(player['id'],0)>=args.max_per_player:continue
            counts[player['id']]=counts.get(player['id'],0)+1
            old=index['items'].get(asset['id'])
            if old and not args.force and old.get('sourceSha256')==engine.file_hash(source) and old.get('subjectPoint')==asset.get('subjectPoint') and (args.no_depth or old.get('reliefUrl')):
                index['players'].setdefault(player['id'],asset['id']);continue
            print('Analyzing',player['id'],asset['id'],flush=True)
            try:
                record=engine.analyze_image(asset,player['id'],not args.no_depth)
                index['items'][asset['id']]=record;index['players'].setdefault(player['id'],asset['id'])
                index['errors']=[e for e in index['errors'] if e.get('assetId')!=asset['id']]
                print('OK',asset['id'],len(record['detections']),'detections',record.get('vertices',0),'vertices',record['processingSeconds'],'s',flush=True)
            except Exception as exc:
                print('ERROR',asset['id'],str(exc),flush=True);traceback.print_exc()
                index['errors']=[e for e in index['errors'] if e.get('assetId')!=asset['id']]
                index['errors'].append({'assetId':asset['id'],'message':str(exc),'time':engine.timestamp()})
            index['meta'].update({'analyzedImages':len(index['items']),'updatedAt':engine.timestamp()})
            engine.atomic_json(path,index);count+=1
            if args.limit and count>=args.limit:break
    engine.unload('yolo','depth')
    if not args.no_search:
        try:
            print('Building actual CLIP and multilingual E5 embeddings',flush=True)
            search=engine.build_search_index()
            index=json.loads(path.read_text('utf-8'));index['meta']['search']=search;engine.atomic_json(path,index)
            print('Search index',search,flush=True)
        except Exception as exc:
            print('SEARCH ERROR',str(exc),flush=True);traceback.print_exc()
            index=json.loads(path.read_text('utf-8'));index['errors'].append({'stage':'search','message':str(exc),'time':engine.timestamp()});engine.atomic_json(path,index)
    print('Finished:',len(index['items']),'analyzed images;',len(index['errors']),'recorded errors',flush=True)

if __name__=='__main__':main()

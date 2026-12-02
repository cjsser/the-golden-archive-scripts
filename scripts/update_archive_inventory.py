"""Rebuild truthful per-player coverage from local files; no network requests."""
from pathlib import Path
import csv,json,collections,datetime
ROOT=Path(__file__).resolve().parents[1]
PLAYING={'club','club_year','action','playing_action'}
AWARDS={'award','award_moment','award_reference'}
def local(a):
 return a.get('status')=='ready' and bool(a.get('url')) and (ROOT/'public'/a['url'].lstrip('/')).is_file()
def main():
 archive=json.loads((ROOT/'data/archive.json').read_text('utf8'))
 modelpath=ROOT/'public/models/sculptures/index.json'
 models=json.loads(modelpath.read_text('utf8')).get('items',{}) if modelpath.exists() else {}
 rows=[]
 for p in archive['players']:
  images=[a for a in p['images'] if local(a)]
  videos=[a for a in p.get('videos',[]) if local(a)]
  voices=[a for a in p.get('audio',[]) if local(a)]
  playing=[a for a in images if a.get('kind') in PLAYING]
  trophies=[a for a in images if a.get('kind') in AWARDS]
  ceremonies=[a for a in trophies if a.get('kind') in {'award','award_moment'}]
  exact=[a for a in playing if a.get('awardYearMatch') is True or (a.get('awardYearMatch') is not False and a.get('year') in p['years'])]
  model=models.get(p['id'],{})
  solid=int(bool(model.get('sculptureUrl')) and (ROOT/'public'/model['sculptureUrl'].lstrip('/')).is_file())
  row={'player_id':p['id'],'player':p['name'],'award_years':'; '.join(map(str,p['years'])),'all_photographs':len(images),'reference_portraits':sum(a['kind']=='portrait' for a in images),'trophy_or_presentation_photos':len(trophies),'presentation_photos':len(ceremonies),'playing_photos':len(playing),'verified_award_year_playing_photos':len(exact),'local_videos':len(videos),'local_match_videos':sum(a.get('contentType')!='interview' for a in videos),'local_audio':len(voices),'full_volume_sculpture':solid,'geometry_method':model.get('method',model.get('geometryType','')),'historical_date_note':'Source dates and award dates remain separate; not every award year has its own verified photograph.'}
  rows.append(row)
  availability=p.setdefault('availability',{})
  availability.update(awardImages='partial' if trophies else 'missing',clubYearImages='partial' if exact else 'missing',playingImages='ready' if playing else 'missing',video='ready' if any(a.get('contentType')=='match_highlights' for a in videos) else ('partial' if videos else 'missing'),originalVoice='ready' if voices else 'missing',reconstruction3d='ready' if solid else 'pending')
  p.setdefault('missingNotes',{}).update(awardImages='Actual trophy or presentation photographs are available; scene and source date are labelled per image.' if trophies else 'No verified trophy photograph acquired.',clubYearImages='Only individually verified source dates count toward award-year coverage; other playing photographs are labelled by their actual or unverified dates.',video='Local clips are available; see original source, content type and duration.' if videos else 'No verified local match clip acquired.',originalVoice='Original speech is locally playable and separately labelled from any generated narration.' if voices else 'No verified original-voice excerpt acquired.',reconstruction3d='Full-volume plaster interpretation of a real playing pose; unseen anatomy is inferred.' if solid else 'A full-volume action sculpture is being prepared.')
 keys=[k for k,v in rows[0].items() if isinstance(v,int)]
 report={'scope':"Men’s Ballon d’Or, 1956–2026",'verifiedAsOf':datetime.datetime.now(datetime.timezone.utc).isoformat(),'distinctWinners':len(rows),'awards':sum(len(p['years']) for p in archive['players']),'cancelledYear':2020,'localAssetCounts':{k:sum(r[k] for r in rows) for k in keys},'playersWithAtLeastOneAsset':{k:sum(r[k]>0 for r in rows) for k in keys},'allRequirementsComplete':False,'remaining':['Verified ceremony and club-match images for every individual award year.','Original voice excerpts for players whose local_audio count is zero.','Local match clips for players whose local_match_videos count is zero.'],'mediaPolicy':['Source dates, award dates and publication dates remain distinct.','Public availability does not grant redistribution rights; individual credits and licences are retained.','Reconstructed backs and occluded anatomy are inferred, not historically measured scans.','Original archival speech and any synthetic voice reconstruction are clearly distinguished.'],'rows':rows}
 if all(row['local_audio']>0 for row in rows):
  report['remaining'].remove('Original voice excerpts for players whose local_audio count is zero.')
 if all(row['local_match_videos']>0 for row in rows):
  report['remaining'].remove('Local match clips for players whose local_match_videos count is zero.')
 (ROOT/'data/coverage.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
 with (ROOT/'data/coverage.csv').open('w',encoding='utf-8-sig',newline='') as f:
  writer=csv.DictWriter(f,fieldnames=list(rows[0]));writer.writeheader();writer.writerows(rows)
 temp=ROOT/'data/archive.inventory.tmp';temp.write_text(json.dumps(archive,ensure_ascii=False,indent=2),encoding='utf8');temp.replace(ROOT/'data/archive.json')
 print(json.dumps({'counts':report['localAssetCounts'],'coveredPlayers':report['playersWithAtLeastOneAsset']}))
if __name__=='__main__':main()

"""Assemble researched records and matching, complete local narrations."""
from pathlib import Path
import argparse, hashlib, json, sys, wave

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from museum_narratives import TOPICS

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--research',required=True);ap.add_argument('--require-audio',action='store_true');args=ap.parse_args()
    records={}
    for name in ['early','middle','recent']:
        path=Path(args.research)/(name+'.json')
        if path.is_file():records.update(json.loads(path.read_text('utf-8')))
    archive=json.loads((ROOT/'data/archive.json').read_text('utf-8'))
    ids=[p['id'] for p in archive['players']]
    if set(records)!=set(ids):raise ValueError('Missing or unexpected research records: '+str(set(records)^set(ids)))
    clips={}
    for path in (ROOT/'public/media/generated-voice').glob('*.json'):
        d=json.loads(path.read_text('utf-8'))
        if d.get('topic') and d.get('answerSha256') and d.get('speechContentVersion',1)>=2:
            key=(d['playerId'],d['topic'],d['answerSha256'])
            if d.get('speechContentVersion',1)>=clips.get(key,{}).get('speechContentVersion',1):clips[key]=d
    count=0;output={}
    for pid in ids:
        player=records[pid]
        if set(player['topics'])!=set(TOPICS):raise ValueError('Incorrect topics: '+pid)
        for topic,entry in player['topics'].items():
            if not isinstance(entry['answer'],str) or not entry['sources']:raise ValueError('Missing answer or sources: '+pid)
            digest=hashlib.sha256(entry['answer'].encode()).hexdigest();voice=clips.get((pid,topic,digest))
            if voice:
                wav=ROOT/'public'/voice['url'].lstrip('/')
                if hashlib.sha256(wav.read_bytes()).hexdigest()!=voice['sha256']:raise ValueError('Audio hash mismatch: '+pid)
                with wave.open(str(wav),'rb') as f:
                    if abs(f.getnframes()/f.getframerate()-voice['durationSeconds'])>.01:raise ValueError('Audio duration mismatch: '+pid)
                entry['voice']={k:voice[k] for k in ['status','url','playerId','topic','model','durationSeconds','sha256','referenceId','referenceSource','referenceSha256','synthetic','label','voiceSimilarityVerified','answerSha256','truncated']}
                count+=1
            elif args.require_audio:raise ValueError('Missing narration: '+pid+'/'+topic)
        output[pid]=player
    result={'version':'2026-11-08-body-only-v2','meta':{'players':48,'topicsPerPlayer':4,'narrationsReady':count,
        'language':'English','voiceDisplayLabel':'AI-RECONSTRUCTED VOICE','spokenDisclosure':False,'narrativeMode':'Source-based first-person adaptation; not original quotations',
        'voiceMode':'OpenVoice V2 reconstruction using each player\u2019s attributed original archive recording',
        'voiceSimilarityVerified':False,'sourceReviewedAt':'2026-11-08'},
        'topicRouting':[{'id':k,'label':v[0],'words':v[1]} for k,v in TOPICS.items()], 'players':output}
    path=ROOT/'public/data/museum-narratives.json';path.parent.mkdir(exist_ok=True)
    temporary=path.with_suffix('.tmp');temporary.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8');temporary.replace(path)
    print(json.dumps({'players':len(output),'answers':sum(len(p['topics']) for p in output.values()),'voices':count,'catalogue':str(path)}))

if __name__=='__main__':main()

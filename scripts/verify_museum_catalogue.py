"""Validate every first-person record, source reference and generated audio."""
from pathlib import Path
import hashlib,json,re,sys,wave

ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
from museum_narratives import answer_question,select_topic

def main():
    archive=json.loads((ROOT/'data/archive.json').read_text('utf-8'))
    catalogue=json.loads((ROOT/'public/data/museum-narratives.json').read_text('utf-8'))
    by_id={p['id']:p for p in archive['players']};assert set(by_id)==set(catalogue['players'])
    records=[];urls=set();refs=set();sources=set();seconds=0
    questions={'journey':'Tell me about your winning journey','clubs':'Which clubs did you represent?', 'earlyLife':'Tell me about your childhood','technique':'How can I study your football technique?'}
    for pid,p in catalogue['players'].items():
        declared={s['url'] for s in p['sources']};assert declared
        for topic,entry in p['topics'].items():
            text=entry['answer'];assert re.search(r'\b(?:I|my|My)\b',text),(pid,topic,'first person')
            assert not re.search(r'[\u4e00-\u9fff]',text),(pid,topic,'English')
            assert set(entry['sources'])<=declared,(pid,topic,'unlisted source')
            for url in entry['sources']:assert url.startswith('https://');sources.add(url)
            result=answer_question(pid,questions[topic]);assert result['answer']==text and result['topic']==topic
            voice=entry['voice'];assert voice['status']=='ready' and voice['synthetic'] and not voice['truncated']
            assert voice['playerId']==pid and voice['topic']==topic
            assert voice['answerSha256']==hashlib.sha256(text.encode()).hexdigest()
            assert voice['referenceSha256'] in {a['sha256'] for a in by_id[pid]['audio']}
            source=next(a for a in by_id[pid]['audio'] if a['sha256']==voice['referenceSha256'])
            assert source['identificationEvidence'] and source['source']==voice['referenceSource']
            assert hashlib.sha256((ROOT/'public'/source['url'].lstrip('/')).read_bytes()).hexdigest()==voice['referenceSha256']
            target=ROOT/'public'/voice['url'].lstrip('/')
            assert hashlib.sha256(target.read_bytes()).hexdigest()==voice['sha256']
            metadata=json.loads(target.with_suffix('.json').read_text('utf-8'))
            assert metadata.get('speechContentVersion')==2 and metadata.get('spokenDisclosure') is False
            assert metadata['text']==re.sub(r'\s+', ' ', text).strip(),(pid,topic,'audio reads only answer')
            with wave.open(str(target),'rb') as f:
                duration=f.getnframes()/f.getframerate();assert 5<duration<180;assert f.getnchannels()==1
                assert abs(duration-voice['durationSeconds'])<.01
            urls.add(voice['url']);refs.add(voice['referenceSha256']);seconds+=duration
            records.append({'player':pid,'topic':topic,'words':len(text.split()),'durationSeconds':round(duration,2),'sources':len(entry['sources'])})
    assert len(records)==192 and len(urls)==192 and len(refs)==48
    for question in ['Were you a goalkeeper?','What position did you play?','Are you a forward or a goalkeeper?']:
        reply=answer_question('omar-sivori',question);assert reply['topic']=='technique';assert re.search(r'forward|attacker|inside.left',reply['answer'],re.I)
        assert not re.search(r'I (?:was|played as) (?:a |the )?goalkeeper',reply['answer'],re.I)
    assert answer_question('lev-yashin','Were you a goalkeeper?')['topic']=='technique'
    assert answer_question('lionel-messi','What do you think about cryptocurrency?')['scopeNote']
    report={'players':48,'firstPersonAnswers':192,'completeNarrations':192,'distinctReferenceRecordings':48,
        'primarySourcePages':len(sources),'totalAudioMinutes':round(seconds/60,2),'allChecksPassed':True,
        'audioReadsOnlyAnswer':True,'audioDecodeAndHashesVerified':True,'voiceSimilarityVerified':False,'humanListeningPerformed':False,'records':records}
    target=ROOT/'research/clean-conversation-2026-11-08/catalogue-verification.json';target.write_text(json.dumps(report,indent=2),encoding='utf-8')
    print(json.dumps({k:v for k,v in report.items() if k!='records'}))

if __name__=='__main__':main()

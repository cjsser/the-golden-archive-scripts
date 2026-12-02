"""Resumeable, local OpenVoice batch: one attributed reference per player.

No samples are uploaded. Each worker owns a shard and commits WAV/metadata
atomically. The final catalogue is assembled only from verified output files.
"""
from pathlib import Path
import argparse, hashlib, json, re, sys, time

PROJECT = Path(__file__).resolve().parents[1]
RUNTIME = PROJECT/'ml/voice_reconstruction'
sys.path.insert(0, str(RUNTIME))
import numpy as np
import torch
from audition import Converter, pcm, speak, write_wav, sha, DISCLOSURE
from service import eligible_references

def identity(player_id, topic, answer, reference):
    text = re.sub(r'\s+', ' ', answer).strip()
    digest = hashlib.sha256(json.dumps({
        'version': 'museum-body-only-v2', 'playerId': player_id,
        'topic': topic, 'text': text, 'reference': reference['referenceSha256'],
        'model': sha(RUNTIME/'model-manifest.json'),
    }, sort_keys=True).encode()).hexdigest()[:32]
    return digest, text

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--catalogue',required=True)
    ap.add_argument('--shard',type=int,default=0);ap.add_argument('--shards',type=int,default=1)
    ap.add_argument('--threads',type=int,default=3);args=ap.parse_args()
    torch.set_num_threads(args.threads);torch.manual_seed(17)
    records=json.loads(Path(args.catalogue).read_text('utf-8'))['players']
    references=eligible_references(PROJECT)
    root=PROJECT/'public/media/generated-voice';root.mkdir(parents=True,exist_ok=True)
    work=PROJECT/'data/voice-jobs/museum';work.mkdir(parents=True,exist_ok=True)
    tasks=[(pid,topic,entry) for topic in ['journey','clubs','earlyLife','technique'] for pid,p in records.items() for key,entry in p['topics'].items() if key==topic]
    tasks=tasks[args.shard::args.shards]
    converter=None;embeddings={};completed=0
    for pid,topic,entry in tasks:
        ref=references[pid];key,text=identity(pid,topic,entry['answer'],ref)
        target=root/(key+'.wav');meta=root/(key+'.json')
        if target.is_file() and meta.is_file():
            saved=json.loads(meta.read_text('utf-8'))
            if saved.get('sha256')==sha(target) and (not re.search(r'\bFA\b', entry['answer']) or saved.get('speechPronunciationVersion')==2):
                completed+=1;print(json.dumps({'player':pid,'topic':topic,'cached':True,'completed':completed,'total':len(tasks)}),flush=True);continue
        started=time.perf_counter();job=work/key;job.mkdir(exist_ok=True)
        source=PROJECT/'public'/ref['url'].lstrip('/')
        if sha(source)!=ref['referenceSha256']:raise ValueError('Reference hash mismatch: '+pid)
        base_voice=speak(text,job/'base.wav')
        if converter is None:converter=Converter()
        base=pcm(job/'base.wav')
        if not 1<len(base)/converter.sr<180:raise ValueError('Invalid narration duration: '+pid)
        if pid not in embeddings:embeddings[pid]=converter.embedding(pcm(source))
        src=converter.embedding(base);tgt=embeddings[pid]
        chunk=converter.sr*12;overlap=int(converter.sr*.08);converted=[]
        for offset in range(0,len(base),chunk-overlap):
            block=base[offset:offset+chunk]
            if len(block)<1024:break
            values=converter.convert(block,src,tgt)
            if converted:
                fade=min(overlap,len(converted[-1]),len(values));ramp=np.linspace(0,1,fade,dtype=np.float32)
                converted[-1][-fade:]=converted[-1][-fade:]*(1-ramp)+values[:fade]*ramp;values=values[fade:]
            converted.append(values)
            if offset+chunk>=len(base):break
        audio=np.concatenate(converted)
        if not np.isfinite(audio).all() or float(np.sqrt(np.mean(audio**2)))<.0001:raise ValueError('Silent or invalid narration: '+pid)
        temp=root/(key+'.part.wav');write_wav(temp,audio,converter.sr)
        decoded=pcm(temp);duration=len(decoded)/converter.sr
        if abs(duration-len(base)/converter.sr)>1:raise ValueError('Duration mismatch: '+pid)
        temp.replace(target)
        metadata={'status':'ready','mode':'archive_reference_voice_reconstruction','synthetic':True,
            'kind':'ai_voice_reconstruction','label':DISCLOSURE,'url':'/media/generated-voice/'+key+'.wav',
            'playerId':pid,'topic':topic,'referenceId':ref['referenceId'],'referenceSource':ref.get('referenceSource'),
            'referenceSha256':ref['referenceSha256'],'sha256':sha(target),'model':'myshell-ai/OpenVoiceV2',
            'baseVoice':base_voice,'speechContentVersion':2,'spokenDisclosure':False,'speechPronunciationVersion':2,'durationSeconds':round(duration,3),'generationSeconds':round(time.perf_counter()-started,3),
            'text':text,'answerSha256':hashlib.sha256(entry['answer'].encode()).hexdigest(),'truncated':False,
            'decodeVerified':True,'humanListeningPerformed':False,'voiceSimilarityVerified':False,
            'sampleRate':converter.sr,'rms':float(np.sqrt(np.mean(decoded**2))),
            'licenceUrl':'https://github.com/myshell-ai/OpenVoice/blob/main/LICENSE',
            'notice':'AI narration reconstructed from this player\u2019s attributed archive sample. Not an original quotation, recording or endorsement. Accent, pitch and delivery also depend on the base speech voice.'}
        temp_meta=root/(key+'.part.json');temp_meta.write_text(json.dumps(metadata,indent=2),encoding='utf-8');temp_meta.replace(meta)
        completed+=1;print(json.dumps({'player':pid,'topic':topic,'seconds':metadata['generationSeconds'],'duration':duration,'completed':completed,'total':len(tasks)}),flush=True)

if __name__=='__main__':main()

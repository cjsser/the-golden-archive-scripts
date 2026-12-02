"""One-shot CPU worker invoked only by the server's internal voice helper."""
from pathlib import Path
import argparse,json,time,hashlib,os
import numpy as np
import torch
from audition import Converter,pcm,speak,write_wav,sha,DISCLOSURE

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--job',required=True);args=ap.parse_args()
    job_path=Path(args.job).resolve();job=json.loads(job_path.read_text('utf-8'))
    project=Path(job['project']).resolve();key=job['key']
    if not job_path.is_relative_to(project/'data/voice-jobs') or len(key)!=32 or any(c not in '0123456789abcdef' for c in key):
        raise ValueError('Invalid internal job')
    reference=job['reference'];source=(project/'public'/reference['url'].lstrip('/')).resolve()
    if not source.is_relative_to(project/'public/media/audio') or sha(source)!=reference['referenceSha256']:
        raise ValueError('Reference location or hash mismatch')
    torch.set_num_threads(4);torch.manual_seed(17)
    start=time.perf_counter();workspace=project/'data/voice-jobs'/key;workspace.mkdir(parents=True,exist_ok=True)
    voice=speak(job['text'],workspace/'base.wav')
    converter=Converter();base=pcm(workspace/'base.wav');ref=pcm(source)
    if len(base)>converter.sr*60: raise ValueError('Response exceeds sixty seconds')
    src=converter.embedding(base);tgt=converter.embedding(ref)
    # Limit intermediate activation memory. Each block is at most 12 s; 80 ms
    # overlaps are cross-faded to avoid clicks at the model window boundaries.
    chunk=converter.sr*12;overlap=int(converter.sr*.08);converted=[]
    for offset in range(0,len(base),chunk-overlap):
        block=base[offset:offset+chunk]
        if len(block)<1024: break
        values=converter.convert(block,src,tgt)
        if converted:
            fade=min(overlap,len(converted[-1]),len(values))
            ramp=np.linspace(0,1,fade,dtype=np.float32)
            converted[-1][-fade:]=converted[-1][-fade:]*(1-ramp)+values[:fade]*ramp
            values=values[fade:]
        converted.append(values)
        if offset+chunk>=len(base):break
    audio=np.concatenate(converted)
    if not np.isfinite(audio).all() or np.sqrt(np.mean(audio**2))<.0001: raise ValueError('Invalid output')
    root=project/'public/media/generated-voice';root.mkdir(parents=True,exist_ok=True)
    temporary=root/(key+'.part.wav');target=root/(key+'.wav');write_wav(temporary,audio,converter.sr)
    decoded=pcm(temporary);temporary.replace(target)
    metadata={'status':'ready','mode':'experimental_voice_reconstruction','synthetic':True,'kind':'ai_voice_reconstruction','label':DISCLOSURE,'url':'/media/generated-voice/'+key+'.wav','playerId':job['playerId'],'referenceId':reference['referenceId'],'referenceSource':reference.get('referenceSource'),'referenceSha256':reference['referenceSha256'],'sha256':sha(target),'model':'myshell-ai/OpenVoiceV2','baseVoice':voice,'durationSeconds':round(len(decoded)/converter.sr,3),'generationSeconds':round(time.perf_counter()-start,3),'text':job['text'],'truncated':job['truncated'],'cached':False,'decodeVerified':True,'humanListeningPerformed':False,'voiceSimilarityVerified':False,'licenceUrl':'https://github.com/myshell-ai/OpenVoice/blob/main/LICENSE','notice':'Experimental tone-color reconstruction from an attributed archive sample. Accent, pitch and delivery depend on the local base voice. The player did not record or endorse these words.'}
    meta_tmp=root/(key+'.part.json');meta_tmp.write_text(json.dumps(metadata,indent=2),encoding='utf-8');meta_tmp.replace(root/(key+'.json'))
    print(json.dumps(metadata))

if __name__=='__main__':main()

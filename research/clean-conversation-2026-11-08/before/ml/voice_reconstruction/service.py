"""Internal server helper: render a server-authored archive answer, never a quote.

Suggested integration: call render_reply(player_id, trusted_answer, project_root)
after the existing grounded guide has produced trusted_answer. Do not expose
arbitrary text/reference paths or uploaded voice samples through a public API.
The short-lived worker releases model RAM after each uncached request.
"""
from pathlib import Path
import hashlib, json, re, subprocess, sys, threading

ROOT = Path(__file__).resolve().parent
LOCK = threading.Lock()
LABEL = 'AI-generated voice reconstruction — not an original recording or statement'

def eligible_references(project_root):
    project = Path(project_root).resolve()
    archive = json.loads((project/'data/archive.json').read_text('utf-8'))
    result = {}
    for player in archive['players']:
        for item in player.get('audio', []):
            if item.get('status') != 'ready' or not item.get('sha256'):
                continue
            if not item.get('url','').startswith('/media/audio/'):
                continue
            source = (project/'public'/item['url'].lstrip('/')).resolve()
            if not source.is_relative_to((project/'public/media/audio').resolve()) or not source.is_file():
                continue
            result[player['id']] = {'playerId': player['id'], 'name': player['name'], 'referenceId': item['id'], 'referenceSha256': item['sha256'], 'referenceSource': item.get('source'), 'referenceLanguage': item.get('language'), 'url': item['url'], 'referenceAvailable': True, 'voiceSimilarityVerified': False, 'model': 'myshell-ai/OpenVoiceV2'}
            break
    return result

def fallback(reason):
    return {'status': 'unavailable', 'synthetic': False, 'mode': 'archive_guide_fallback', 'label': 'Archive guide voice · not the player', 'reason': reason}

def render_reply(player_id, trusted_answer, project_root, *, wait_seconds=2):
    """Render a bounded English guide answer; return audio metadata or fallback.

    The caller owns authorization/grounding. This function accepts no user path,
    model choice, shell command, SSML, reference upload, or arbitrary output URL.
    """
    if not isinstance(player_id, str) or not re.fullmatch(r'[a-z0-9-]{1,80}', player_id):
        return fallback('Unknown player.')
    project = Path(project_root).resolve()
    reference = eligible_references(project).get(player_id)
    if not reference:
        return fallback('No source-attributed original speech sample is available for this player.')
    # Prefer the complete, source-reviewed museum narration over regenerating
    # an excerpt. Matching includes the exact answer and this player's sample.
    try:
        catalogue = json.loads((project/'public/data/museum-narratives.json').read_text('utf-8'))
        topics = catalogue['players'][player_id]['topics'].values()
        normalized = re.sub(r'\s+', ' ', str(trusted_answer)).strip()
        for entry in topics:
            if re.sub(r'\s+', ' ', entry['answer']).strip() != normalized:
                continue
            voice = entry.get('voice', {})
            url = voice.get('url', '')
            if not re.fullmatch(r'/media/generated-voice/[a-f0-9]{32}\.wav', url):
                continue
            audio = project/'public'/url.lstrip('/')
            metadata = json.loads(audio.with_suffix('.json').read_text('utf-8'))
            if metadata.get('playerId') != player_id or metadata.get('referenceSha256') != reference['referenceSha256']:
                continue
            if hashlib.sha256(audio.read_bytes()).hexdigest() == metadata.get('sha256'):
                return {**metadata, 'cached': True}
    except (OSError, ValueError, KeyError, TypeError):
        pass
    if not (ROOT/'models/openvoice-v2/checkpoint.pth').is_file():
        return fallback('The local voice reconstruction model is not installed.')
    answer = re.sub(r'\s+', ' ', str(trusted_answer)).strip()
    # All public output is English. Strip markup while preserving plain prose.
    answer = re.sub(r'https?://\S+|<[^>]*>|[*`#]', '', answer).strip()
    if not answer:
        return fallback('No guide answer is available to read.')
    truncated = len(answer)>480
    if truncated:
        answer = answer[:480].rsplit(' ',1)[0]
        boundary = max(answer.rfind('. '), answer.rfind('? '), answer.rfind('! '))
        if boundary>180: answer=answer[:boundary+1]
        else: answer+='.'
    text = 'AI generated voice reconstruction. This is not a real recorded statement. '+answer
    manifest_sha = hashlib.sha256((ROOT/'model-manifest.json').read_bytes()).hexdigest()
    identity = json.dumps({'model':manifest_sha,'reference':reference['referenceSha256'],'text':text},sort_keys=True)
    key = hashlib.sha256(identity.encode('utf-8')).hexdigest()[:32]
    output_root = project/'public/media/generated-voice'
    metadata_path = output_root/(key+'.json')
    output_path = output_root/(key+'.wav')
    if metadata_path.is_file() and output_path.is_file():
        result=json.loads(metadata_path.read_text('utf-8'))
        if hashlib.sha256(output_path.read_bytes()).hexdigest()==result.get('sha256'):
            return {**result, 'cached': True}
    if not LOCK.acquire(timeout=wait_seconds):
        return fallback('The local voice worker is busy. Try again after the current response finishes.')
    try:
        output_root.mkdir(parents=True,exist_ok=True)
        jobs=project/'data/voice-jobs'; jobs.mkdir(parents=True,exist_ok=True)
        job={'key':key,'playerId':player_id,'project':str(project),'text':text,'reference':reference,'truncated':truncated}
        job_path=jobs/(key+'.json'); job_path.write_text(json.dumps(job),encoding='utf-8')
        result=subprocess.run([sys.executable,str(ROOT/'worker.py'),'--job',str(job_path)],capture_output=True,text=True,timeout=150,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        if result.returncode!=0:
            return fallback('Local voice reconstruction could not finish. The written archive answer remains available.')
        return json.loads(metadata_path.read_text('utf-8'))
    except (OSError,ValueError,subprocess.TimeoutExpired):
        return fallback('Local voice reconstruction is unavailable. The written archive answer remains available.')
    finally:
        LOCK.release()

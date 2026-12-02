"""Local, disclosed OpenVoice V2 conversion; no network calls or pip dependencies.

Tone-color extraction/conversion follows the official MIT OpenVoice API. This
adapter uses FFmpeg PCM and Python wave I/O to avoid incompatible legacy audio
dependencies. Model modules remain unchanged upstream code. No invisible
watermark model is used; spoken disclosure and metadata identify every output.
"""
from pathlib import Path
import argparse, hashlib, json, subprocess, sys, time, wave, shutil
import numpy as np
import torch
import imageio_ffmpeg

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / 'vendor'))
DISCLOSURE = 'AI-generated voice reconstruction. Not an original recording or statement.'

def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()

def pcm(path, sr=22050):
    p = subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), '-v', 'error', '-i', str(path), '-ac', '1', '-ar', str(sr), '-f', 'f32le', '-'], capture_output=True, check=True)
    return np.frombuffer(p.stdout, dtype='<f4').copy()

def write_wav(path, values, sr):
    values = np.clip(values, -1, 1)
    with wave.open(str(path), 'wb') as wav:
        wav.setnchannels(1); wav.setsampwidth(2); wav.setframerate(sr)
        wav.writeframes((values * 32767).astype('<i2').tobytes())

def speak(text, path):
    text_path = Path(path).with_suffix('.txt')
    text_path.write_text(text, encoding='utf-8')
    shell = shutil.which('pwsh') or shutil.which('powershell.exe')
    result = subprocess.run([shell, '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', str(ROOT / 'sapi_speak.ps1'), '-TextFile', str(text_path.resolve()), '-WaveFile', str(Path(path).resolve())], capture_output=True, text=True, check=True, timeout=60)
    return result.stdout.strip()

class Converter:
    def __init__(self):
        from openvoice.models import SynthesizerTrn
        self.cfg = json.loads((ROOT / 'models/openvoice-v2/config.json').read_text('utf-8'))
        self.data = self.cfg['data']; self.sr = self.data['sampling_rate']
        self.model = SynthesizerTrn(0, self.data['filter_length']//2+1, n_speakers=0, **self.cfg['model']).eval()
        weights = torch.load(ROOT / 'models/openvoice-v2/checkpoint.pth', map_location='cpu', weights_only=True)
        mismatch = self.model.load_state_dict(weights['model'], strict=True)
        self.window = torch.hann_window(self.data['win_length'])

    def spec(self, values):
        y = torch.tensor(values, dtype=torch.float32).unsqueeze(0)
        n, hop, win = self.data['filter_length'], self.data['hop_length'], self.data['win_length']
        y = torch.nn.functional.pad(y.unsqueeze(1), ((n-hop)//2, (n-hop)//2), mode='reflect').squeeze(1)
        stft = torch.stft(y, n, hop_length=hop, win_length=win, window=self.window, center=False, normalized=False, onesided=True, return_complex=True)
        return torch.sqrt(stft.abs().square() + 1e-6)

    @torch.inference_mode()
    def embedding(self, audio):
        return self.model.ref_enc(self.spec(audio).transpose(1, 2)).unsqueeze(-1)

    @torch.inference_mode()
    def convert(self, values, source_embedding, target_embedding):
        spec = self.spec(values)
        lengths = torch.tensor([spec.size(-1)], dtype=torch.long)
        return self.model.voice_conversion(spec, lengths, sid_src=source_embedding, sid_tgt=target_embedding, tau=0.3)[0][0,0].cpu().numpy()

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--project', default='D:/codingclassfinal/ballondor')
    parser.add_argument('--player', default='michael-owen')
    parser.add_argument('--threads', type=int, default=4)
    parser.add_argument('--text', default='This is an AI generated voice reconstruction, not a real recorded statement. Michael Owen won the Ballon d Or in two thousand and one.')
    args = parser.parse_args()
    torch.set_num_threads(args.threads); torch.manual_seed(17)
    project = Path(args.project)
    archive = json.loads((project/'data/archive.json').read_text('utf-8'))
    player = next(p for p in archive['players'] if p['id']==args.player)
    reference = next(a for a in player.get('audio',[]) if a.get('status')=='ready' and a.get('url','').startswith('/media/audio/'))
    source = project/'public'/reference['url'].lstrip('/')
    if reference.get('sha256') and sha(source) != reference['sha256']:
        raise ValueError('Reference hash mismatch')
    out = ROOT/'auditions'/args.player; out.mkdir(parents=True, exist_ok=True)
    start = time.perf_counter()
    base_voice = speak(args.text, out/'base.wav')
    base_seconds = time.perf_counter()-start
    t = time.perf_counter(); converter = Converter(); load_seconds = time.perf_counter()-t
    base = pcm(out/'base.wav'); ref = pcm(source)
    t = time.perf_counter()
    source_embedding = converter.embedding(base)
    target_embedding = converter.embedding(ref)
    converted = converter.convert(base, source_embedding, target_embedding)
    inference_seconds = time.perf_counter()-t
    target = out/'ai-voice-reconstruction.wav'
    write_wav(target, converted, converter.sr)
    checked = pcm(target)
    if not np.isfinite(checked).all() or np.sqrt(np.mean(checked**2)) < 0.0001:
        raise RuntimeError('Output audio is silent or invalid')
    report = {'playerId': args.player, 'text': args.text, 'disclosure': DISCLOSURE, 'synthetic': True, 'kind': 'ai_voice_reconstruction', 'model': 'myshell-ai/OpenVoiceV2', 'baseVoice': base_voice, 'referenceId': reference['id'], 'referenceSource': reference['source'], 'referenceSha256': sha(source), 'output': str(target), 'sha256': sha(target), 'durationSeconds': len(checked)/converter.sr, 'sampleRate': converter.sr, 'rms': float(np.sqrt(np.mean(checked**2))), 'timings': {'baseSeconds': base_seconds, 'loadSeconds': load_seconds, 'conversionSeconds': inference_seconds, 'totalSeconds': time.perf_counter()-start}, 'cpuThreads': args.threads, 'torch': torch.__version__, 'decodeVerified': True, 'humanListeningPerformed': False, 'voiceSimilarityVerified': False, 'limitation': 'Experimental tone-color transfer from a short archive sample. Accent, pitch and delivery depend on the local base voice; similarity is not guaranteed. This is not the player speaking or endorsing the words.'}
    try:
        import psutil
        report['rssMiB'] = psutil.Process().memory_info().rss / 1048576
    except ImportError: pass
    (out/'report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print(json.dumps(report, indent=2))

if __name__=='__main__': main()

# Experimental local voice reconstruction

This is an actual OpenVoice V2 tone-color conversion prototype using a source-attributed player interview as the reference and an installed Windows English voice as the base speech. It is **AI-generated voice reconstruction, not an original recording or statement**. It does not prove a convincing biometric voice match. Original interview files and catalogue metadata remain separate and unchanged.

## Tested result

The Michael Owen audition generated a 10.22-second mono WAV at 22.05 kHz in 8.67 seconds end-to-end on this CPU-only machine, using four Torch threads and about 687 MiB resident RAM. The actual converter stage took 3.84 seconds. These are one local measurement, not a general performance guarantee. `auditions/michael-owen/report.json` contains hashes, source attribution, text, timings, and automatic transcription.

Whisper recovered the complete spoken AI disclosure and the 2001 award fact. It misspelled the proper names. No human listening or biometric voice similarity validation has been performed. Tone, accent, rhythm and pitch can retain properties of the Windows base voice; noisy, translated and historical references may perform less well. The child environment exposes Microsoft Zira Desktop. If an English male voice is enabled in the parent process, the helper selects it automatically. All synthesis is offline after setup.

The source catalogue now contains 48 source-attributed original-speech references. `service.eligible_references(project_root)` reads the current archive dynamically. This availability count is not a claim that all 48 reconstructions have passed an audition. Players without an eligible reference receive a generic archive-guide fallback.

## Why this model

- [Official OpenVoice repository](https://github.com/myshell-ai/OpenVoice) and [official model repository](https://huggingface.co/myshell-ai/OpenVoiceV2) identify V2 as MIT licensed. The 131 MB converter is ungated and requires no account or paid API.
- The [official cross-lingual demo](https://github.com/myshell-ai/OpenVoice/blob/main/demo_part2.ipynb) allows the base TTS to be changed. This prototype uses local Windows System.Speech instead of the demo's remote TTS.
- The [official model modules](https://github.com/myshell-ai/OpenVoice/tree/main/openvoice) are downloaded unchanged at a pinned commit, with SHA256 records and the full MIT notice. The small adapter follows the official extraction/conversion path but uses FFmpeg/Python WAV I/O and complex Torch STFT to avoid legacy dependency conflicts with Python 3.14.
- [XTTS v2](https://huggingface.co/coqui/XTTS-v2) was considered. Its [CPML licence](https://huggingface.co/coqui/XTTS-v2/raw/main/LICENSE.txt) restricts model and output use to noncommercial purposes; its larger model/dependency stack was unnecessary for this first CPU audition. No XTTS checkpoint was downloaded.
- Pocket TTS was not used: the [current official model repository](https://huggingface.co/kyutai/pocket-tts) requires account acceptance and includes explicit consent conditions for cloning. No gate or restriction was bypassed.

The model licence does not change the rights attached to the interview recordings or imply a player's endorsement. Existing source and rights notes are preserved. This is a local educational prototype; it does not turn copyrighted references into open-licensed recordings.

## Reproduction

Use the existing Anaconda Python. Run `setup_openvoice.py` once with network access. It downloads only official weights and five upstream model modules; no pip packages or system configuration are changed. Run `audition.py --player michael-owen`, then `review_audition.py michael-owen` for optional local Whisper content review. `smoke_service.py` exercises actual generation, cache reuse, missing-reference fallback and invalid-ID rejection entirely under this workspace.

## Installed server integration

The runtime is installed in `ml/voice_reconstruction`. `voice_server.py` exposes a separate local companion on port 8770; `launcher.py` starts or reuses it when the port is confirmed available. The existing archive stays on port 8765. The browser's explicit **Experimental reconstructed voice** option checks companion readiness with a 2.5-second deadline, then sends only `{playerId, question}` to its `/api/chat` route. The companion obtains the answer from the grounded archive before invoking the helper below.

After the existing grounded archive guide has produced a response, an explicit voice request can call:

```python
from ml.voice_reconstruction.service import render_reply
result['voice'] = render_reply(player_id, result['answer'], PROJECT_ROOT)
result['syntheticVoice'] = result['voice'].get('synthetic', False)
```

The public companion request accepts exactly `playerId` and `question`; it rejects client-authored answers, reference paths and extra fields. The UI uses a 150-second synthesis deadline. Failed health checks or synthesis preserve the written answer, sources and optional ordinary device speech. Turning speech off, changing the player or leaving the museum stops playback. Generated audio paths are restricted to the companion's hash-addressed WAV route.

Actual offline CPU synthesis, caching and WAV decode passed. The companion was unavailable to the native browser during final inspection; the fallback to sourced text was verified. Voice resemblance remains unverified. Tool-process loopback connections were denied separately, so the in-process protocol tests do not establish live host networking. The launcher treats denied or timed-out probes as indeterminate and never starts a duplicate service merely because a probe failed. Detailed evidence is in `research/voice-reconstruction`.

Every generated clip starts with an audible AI disclosure, carries its full text and reference provenance in JSON, and returns the visible label `AI-generated voice reconstruction — not an original recording or statement`. Keep this label beside every generated audio player. Generic fallback must say `Archive guide voice · not the player`. Never reuse the original-interview badge or say that the player recorded the generated answer.

The helper has a single-worker lock, a 150-second timeout, a 480-character answer bound, 12-second inference windows, source path/hash checks, a hash-addressed output cache and a short-lived subprocess to release Torch memory. It writes only generated WAV/JSON under `public/media/generated-voice` and internal jobs under `data/voice-jobs`. It does not overwrite original speech. The API should not return private job paths. Existing browser speech synthesis can read the grounded response when `status` is `unavailable`.

The watermark model is not downloaded or used. Synthetic identification is audible and explicit in metadata/UI. No generated file is represented as an authentic player recording.

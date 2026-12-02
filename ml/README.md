# Local machine learning and image-to-space translation

This pipeline runs real model inference and precomputes results for the offline exhibition. Checkpoints are stored in the project's `models/` directory. It does not call a remote inference API.

## Models

| Model | Actual role | Selection rationale |
| --- | --- | --- |
| [Ultralytics YOLO11x-seg](https://docs.ultralytics.com/models/yolo11/) | COCO object boxes and instance masks, including people and footballs | The high-accuracy X variant in the YOLO11 segmentation family. It does not identify a person's identity. |
| [Depth Anything V2 Small](https://huggingface.co/depth-anything/Depth-Anything-V2-Small-hf) | Relative depth inferred from a single image | Runs on this computer's CPU. It is not claimed to be the most accurate checkpoint available across all hardware. |
| [OpenAI CLIP ViT-B/32](https://huggingface.co/openai/clip-vit-base-patch32) | Image embeddings and zero-shot visual tags for portraits, matches, trophies, interviews and shirt colours | Reuses the complete checkpoint from the user's previous workshop, copied into this project. |
| [Multilingual E5 Small](https://huggingface.co/intfloat/multilingual-e5-small) | Natural-language retrieval of player facts and media metadata | Encodes multilingual queries, including Chinese and English, directly. |
| [Qwen3-0.6B](https://huggingface.co/Qwen/Qwen3-0.6B), optional | Local English archive-guide dialogue | CPU inference in non-thinking mode, grounded in the selected player's record. It is not a voice model and does not speak as the player. |

The downloader records source URLs, byte sizes, licenses and SHA-256 hashes in `models/manifest.json`. YOLO's AGPL license applies to redistribution; other model licenses are also recorded in that manifest.

## Translation method

1. Keep the original photograph and its provenance. Identity and date come from archive annotations, not model guesses.
2. Run YOLO11x-seg. Portraits default to the largest central person. Match photographs use a curator's normalized `subjectPoint` annotation to select the correct instance instead of a larger opponent. This is not facial identification. If no person is detected, retain the full frame and say so; a failed annotated-point match requires review.
3. Infer relative depth with Depth Anything V2 and normalize it using depth percentiles.
4. Map pixel coordinates and inferred depth into 3D points. Sample the original photo for colour. Connect adjacent valid points into a surface while excluding large depth discontinuities.
5. Export the same surface as a coloured GLB, PLY and browser point-cloud JSON. Save the instance mask, transparent cutout and depth image for inspection.

**The result is a 2.5D visible-surface relief, not a complete human scan or a full-body reconstruction.** A single photograph contains no back-side evidence, and the depth has no metric scale. The exhibition and exported metadata retain this limitation. A future image-to-3D service can replace the relief GLB with a full reconstruction without changing the archive interface.

## Run

```powershell
python scripts/download_models.py
python scripts/analyze_archive.py
```

The analyzer processes locally available archive images and creates both embedding indexes. It skips successful outputs when the source SHA-256 and curator annotation are unchanged. Media imported in the exhibition's interface, stored in `data/imports.json`, are included in incremental analysis and retrieval.

```powershell
# Cover one image per player first.
python scripts/analyze_archive.py --max-per-player 1

# Rebuild retrieval indexes only.
python scripts/analyze_archive.py --search-only

# Recompute one player's outputs.
python scripts/analyze_archive.py --player lionel-messi --force
```

Missing media, missing checkpoints and inference failures produce explicit errors. No random boxes or fabricated confidence values are substituted.

## Service integration

```python
from ml.engine import search, status
results = search('Argentine players and their award-winning careers', limit=12)
```

Search results contain `playerId`, optional `assetId`, `score` and `source='multilingual-e5'`. The score is cosine similarity, not a probability that a historical claim is correct. If the index is unavailable, the function raises an explicit exception so a caller can separately label a keyword-search fallback.

`public/analysis/index.json` uses media IDs as keys in `items`. Each record contains normalized boxes `box:[x1,y1,x2,y2]`, detector confidence values, contours, output URLs, the source hash and generation time. `players` maps player IDs to their principal image IDs.

`visualTags` contain `label`, `score`, `similarity` and `scoreType='cosine similarity'`. `score` and `similarity` are the same real CLIP cosine value; they are not calibrated classification probabilities. Hidden multilingual tag aliases assist retrieval while presentation labels remain English.

Image paths are restricted to the project's `public/media/` directory. Model checkpoints are loaded locally and are never exposed through the exhibition's public directory.

## Optional local dialogue

```powershell
python scripts/download_models.py --only qwen3-0.6b
```

```python
from ml.dialogue import generate_result
result = generate_result(player, 'What makes this career distinctive?')
```

The result includes the actual method, model and elapsed time. Straightforward award-year and club facts can continue to use the host's deterministic archive answers. Unknown childhood and future questions use explicit archive rules. A generation lock, a 180-token cap and validation checks bound local model use; a host can preserve its deterministic answer whenever generation fails. The small model can still make mistakes, so the interface should identify it as an AI archive guide and display source links. It never produces a player's voice.

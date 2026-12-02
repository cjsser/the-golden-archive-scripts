# The Golden Archive

An independent, English-language Ballon d’Or exhibition built for local use. Original black-and-gold art direction brings together historical records, real photographs, playable films, original interviews, machine analysis and white-plaster action sculptures.

The archive covers the men’s award from 1956 through 2026: **48 distinct winners and 70 award records**. The cancelled 2020 award has no winner. The collection is a documented research archive; its photographs, recordings and reconstructed sculptures have different evidence and coverage limits.

## Open the exhibition

In `D:\codingclassfinal\ballondor`, double-click **Start Exhibition.cmd**. The launcher uses the Python available on `PATH`, checks local services and opens:

**http://127.0.0.1:8765**

Alternatively, from the project folder:

```powershell
python launcher.py
```

Use the Python environment containing the installed project dependencies. The completed media and 3D assets are served locally; ordinary browsing does not submit paid generation jobs. A current browser with WebGL and hardware acceleration is needed for the sculpture views and museum. Downloaded Three.js modules are included in `public/vendor`.

The revised launcher starts or reuses the archive on port **8765** and the optional voice companion on **8770**. It preserves existing services and writes new process output to `logs`. If another application occupies either port, it reports the conflict without closing that application. Keep the launcher terminal open when it started the main server; Ctrl+C stops only the services it started. Reusing an existing archive leaves its processes running.

If the first connection check times out, the launcher now uses an exclusive loopback-port check to distinguish an unused port from an occupied or inaccessible one. It starts a service only when the port is confirmed free. Permission failures remain errors. The latest startup result is saved in `logs/launcher-status.json`; server output is in `logs/archive-server.log`. After restarting Windows, run the launcher again before opening the local address.

```powershell
python launcher.py --check
```

This reads service status without starting a process. A missing voice companion does not prevent archive browsing or ordinary guide responses.

## Seven chapters

| Chapter | Experience |
| --- | --- |
| **00 · The Story** | The award’s origins, each player’s background, playing qualities, clubs, achievements and sourced biography. |
| **01 · The Moment** | Actual award presentations and official trophy photographs, with separate category filters and honest date labels. |
| **02 · On the Pitch** | Real playing photographs, a verified award-year filter, human-eye viewing, object detection and person segmentation. |
| **03 · Video** | 48 locally playable match/highlight excerpts: one per winner, with player/topic search, first-award-decade filters, source context and separate footage dates. |
| **04 · The Voice** | Original recorded player speech with waveform displays and provenance. |
| **05 · Sculptures** | Solid action-pose interpretations in white plaster, with source photographs, method descriptions and point-cloud views. |
| **06 · Golden World** | An interactive museum arranged in rings by each player’s first winning decade, surrounding a Blender-modelled trophy. |

Drag to orbit and use the wheel to zoom in 3D views. In Golden World, use **WASD or the arrow keys** to move, select a player to approach an exhibit, filter by decade and switch between solid and point-cloud modes. The interface includes search, asset details, source links and local imports.

## What is actually in the archive

The following media inventory was checked during this revision. `data/coverage.json` and `data/coverage.csv` provide the per-player breakdown; `/api/status` reports the running collection.

| Material | Local files | Players represented |
| --- | ---: | ---: |
| All photographs | 196 | 48 |
| Reference portraits | 48 | 48 |
| Trophy or presentation photographs | 54 | 48 |
| Presentation photographs, within that group | 23 | 20 |
| Playing photographs | 88 | 48 |
| Verified award-year playing photographs, within that group | 13 | 10 |
| Videos | 48 | 48 |
| Match or highlight videos, within that group | 48 | 48 |
| Original voice excerpts | 48 | 48 |

Subset rows overlap and must not be added together. Other photographs include contextual material that is deliberately excluded from the playing and award categories.

Every winner has a real playing photograph and a trophy-related photograph. This does **not** mean every individual award year has its own ceremony image or club-match image. An official photograph of a player holding the trophy is a trophy reference unless its actual presentation context is established. A publication date, a photograph’s date and an award year remain separate. Undated or reused source photographs retain that limitation. Ordinary portraits and goal-celebration group pictures do not substitute for playing action.

Original voice and match-video coverage are complete for all 48 players. Each winner has one local match/highlight excerpt lasting 30–60 seconds. The video revision added 34 clips, retained 14, replaced Figo’s interview and retired the second active Benzema entry. Retired source files remain in the project; provenance is retained in `research/video-expansion-2026-11-05`. A slideshow, generated speech or a link to a streaming page does not count as a downloaded original recording.

## Sculpture geometry and machine analysis

The installed collection contains **48 full-volume action sculptures: 42 reviewed Meshy reconstructions and 6 local anatomical pose fits**. Both detailed and museum-resolution exports pass closed-mesh validation. The final Blender scene is validated against the installed sculpture index. The six local fallbacks are Stanley Matthews, Denis Law, George Best, Michel Platini, Jean-Pierre Papin, Matthias Sammer. The authorized 1,250 existing Meshy credits funded 50 jobs; 42 usable results are installed, including 3 documented local repairs. Failed outputs and source evidence are retained in `research/meshy`. `data/reconstruction-budget.json` records the final decisions and zero remaining authorized credits.

The collection combines reviewed Meshy image-to-3D outputs with local anatomical models fitted to photographed poses. Published geometry uses white-plaster materials, museum-resolution models and corresponding point clouds. Review compares front, rear and side views with the source; severely hollow torsos, missing limbs or failed anatomy are held back, repaired with a documented method, or replaced with a local fitted model. Raw generated files and review evidence are retained separately.

These are **interpretations of photographs, not measured scans of the players**. Unseen backs, occluded limbs, surface detail and portions of anatomy are inferred. A complete mesh does not prove historical or biometric accuracy. Each source photograph, selected subject and reconstruction method remain traceable.

The image inspector also retains a separate, genuine **2.5D depth-analysis** pipeline:

- YOLO detection and person segmentation produce boxes, confidence scores and masks. Curated subject points help choose the intended person in group scenes; the detector does not identify the player by name.
- Depth Anything estimates relative depth from one photograph. The resulting relief and point cloud are depth studies, distinct from the solid action sculptures.
- CLIP supplies image features and visual similarity. Multilingual E5 supplies text retrieval. Similarity scores are model outputs, not probabilities of historical truth.
- A small local Qwen model supports interpretive guide questions, with validation and a factual fallback. Source-backed archive answers remain available without it.

Analysis files and source hashes are indexed in `public/analysis/index.json`; model sources and licences are recorded under `models` and `ml`. Imported images require an incremental analysis run before machine overlays become available:

```powershell
python scripts/analyze_archive.py --max-per-player 0
python scripts/analyze_archive.py --search-only
python scripts/update_archive_inventory.py
```

The first command can be computationally expensive. The search-only command rebuilds retrieval metadata when the analysis itself does not need regeneration.

## Original speech and experimental reconstructed voice

The 48 original excerpts are source-attributed recordings of actual speech. The latest revision added 27 original-language clips, each 10.5–15 seconds, while retaining the previous 21 files and records unchanged. The Voice chapter supports player/country/topic search, language filtering, English context, measured waveforms and separate recording, publication and award dates. Their file provenance, speaker checks and excerpt timing are retained in the archive and research records. They remain independently playable and are never relabelled as newly spoken answers.

The optional **OpenVoice V2 companion on port 8770** converts a local base voice using an eligible original recording as a reference. Visitors opt into it in the dialogue interface. Every generated clip includes an audible disclosure and must carry this visible label:

> AI-generated voice reconstruction — not an original recording or statement

**Voice resemblance and speaker identity are unverified.** A source-attributed reference is not proof that the generated output sounds convincingly like that player. The player did not record or endorse the generated answer. Availability of 48 references does not mean 48 individually validated reconstructions. Actual offline CPU synthesis passed; live browser synthesis on 8770 was unavailable during final inspection. The UI fallback to sourced text and ordinary guide speech was verified natively.

The companion obtains the factual answer from the main archive service before synthesising it; it does not accept arbitrary client-supplied answers or reference-file paths. Generated WAVs and their metadata are stored separately in `public/media/generated-voice`. Synthesis runs locally, one request at a time, and can take several seconds. When unavailable or unsuccessful, the interface uses ordinary guide speech, labelled **Archive guide voice · not the player**. Generated output never counts toward the original-recording inventory.

Runtime details and limitations are in `ml/voice_reconstruction/README.md`. The companion is restricted to loopback and the two local archive origins. The main archive can optionally use a separately configured chat endpoint; otherwise its guide and voice processing use the installed local components.

## Blender scene and bridge

The current scene is:

`blender/ballon-dor-action-museum.blend`

Open it in Blender to inspect the standalone action museum. The browser uses exported local GLB models and does not require Blender to remain open.

For the optional Blender MCP bridge, start the archive first, then run:

```powershell
powershell -ExecutionPolicy Bypass -File .\blender\start-mcp.ps1
```

The script finds the configured Blender installation, opens the action-museum scene in the background and starts the bridge. Use `-BlenderPath` with an absolute executable path when needed. Keep the terminal open for that instance. The MCP transport uses port **9876**; an existing instance should be reused or explicitly closed by its owner. Web selection, decade, display mode and trophy rotation are exchanged through the local stage state. The stdio adapter is `scripts/archive_mcp.py`.

## Sources, reproduction and checks

`data/archive.json` records players, award-year clubs, biographies and asset provenance. Assets retain source URLs, dates or date uncertainty, creator/rights information and stable IDs. Collection manifests and file hashes under `research` connect downloaded files, derivatives and review decisions. The reproducible collection scripts retain unsuccessful candidates and download failures so gaps can be investigated without fabricating replacements.

Sources include official Ballon d’Or/UEFA material, clubs and their museums, institutional archives and individually credited Commons files. Public availability does not grant redistribution rights. Consult each asset’s licence and credit before publishing or sharing the collection. Model-code licences do not change the rights attached to photographs or interview recordings.

Useful checks from the project folder:

```powershell
npm run check
node scripts/verify_frontend.mjs
node scripts/verify_voice_frontend.mjs
node scripts/verify_scene_framing.mjs
python scripts/verify_local_release.py
python scripts/verify_system.py
```

`verify_local_release.py` checks files, full recording decode and handlers without sockets. The latest native browser observations and current coverage are recorded in `research/delivery-status.json`. The older socket-based system/MCP report predates this release and is not a new end-to-end result.

The system checks exercise local routes, asset existence, media byte ranges, English sourced answers, input validation and Blender bridge synchronisation. They use a separate test HTTP port. The Blender portion needs Blender and an available or compatible MCP instance on port 9876. Automated checks do not replace visual model review, browser inspection or human listening. Current reports are saved in `research`; use their timestamps and details rather than assuming an earlier report covers later edits.

The project’s main areas are `public` for the exhibition and local media, `data` for archive records and coverage, `ml` and `models` for local inference, `scripts` for collection and verification, `blender` for the standalone scene and bridge, and `research` for provenance and review evidence.

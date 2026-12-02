BALLON D'OR — BLENDER EXHIBITION

Presentation language: English. Player names retain their original spelling.
Archive range is read from data/archive.json; current dataset: 1956–2026.

trophy.blend: original procedural trophy, exactly 12 pentagons + 20 hexagons,
gold PBR materials, pyrite mineral base, studio camera and lighting.
ballon-dor-museum.blend: trophy, dense trophy points, sparse architectural
points, decade rings and 48 attributed, model-inferred photo reliefs.
All portraits are labelled 2.5D PHOTO RELIEF. These preserve only the visible
surface inferred from one photograph, and are not full-body scans.

Rebuild after adding photos:
  blender --background --factory-startup --python scripts/build_blender_scene.py
Add '-- --render' to regenerate the transparent trophy preview.
Add '-- --render-museum' to regenerate the wide museum render.
The script uses Cycles CPU rendering and denoising. A CUDA GPU is not
required. Verified here with Blender 5.2.3 LTS on Windows. The final scene
contains 48 reliefs and 48 point versions; allow RAM for approximately
one million mesh vertices. Actual point rendering uses Geometry Nodes.

Web interface / Blender bridge:
1. Start the local website, port 8765.
2. Run powershell -ExecutionPolicy Bypass -File blender/start-mcp.ps1
   This opens the standalone museum in background Blender and starts the
   existing official MCP addon on localhost:9876. Existing Blender files
   and user preferences are not modified.
   Keep that terminal open. Ctrl+C stops this instance. Do not launch
   another server if port 9876 is already occupied. The launcher also
   accepts -BlenderPath "C:\path\to\blender.exe".
3. The website /api/stage controls rotation, solid/points mode, decade,
   and selected person. Only bounded JSON is read; no HTTP Python execution.
4. To see the scene interactively, open the museum .blend in Blender,
   then run stage_bridge.py in its scripting workspace. The bpy.app.timers
   callback polls the same stage endpoint.

Connectivity checks:
- BALLON_DOR_MCP_READY means that the local Blender socket is listening.
  It does not prove that an external MCP tool has reached that socket.
- Verify the native get_blendfile_summary_datablocks tool. Its active
  scene should be "Ballon d Or — Memory in Motion".
- If a native tool times out while the website is reachable, check that
  the MCP process and Blender share the same host and local networking
  permissions. This project does not change Windows firewall settings.
- A missing extension error means the official Blender MCP extension
  must be enabled in Preferences before launching this bridge.
- Port 8765 is the website. Port 9876 is the official Blender MCP socket.
  The bridge only reads /api/stage and never executes website Python.
- Blender .blend thumbnails can be unavailable in sandboxed folders;
  the generated .blend and PNG render outputs remain usable.

No C4D/Meshy work or full-body reconstruction is claimed. The trophy is an
original educational interpretation, not an official product scan.

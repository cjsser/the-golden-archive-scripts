"""Start installed official MCP server and stage bridge in one Blender process.
This runs only against the separately generated museum .blend.
"""
import bpy, pathlib, importlib, time, runpy
ROOT=pathlib.Path(__file__).resolve().parents[1]
bridge=runpy.run_path(str(ROOT/'blender/stage_bridge.py'))
module='bl_ext.lab_blender_org.mcp.mcp_to_blender_server'
try:
    server=importlib.import_module(module)
except ModuleNotFoundError as exc:
    raise RuntimeError('The official Blender MCP extension is required. Enable the installed MCP extension in Blender Preferences, then retry this launcher.') from exc
server.start('localhost',9876)
print('BALLON_DOR_MCP_READY localhost:9876',flush=True)
print('This confirms the local socket is listening; verify with a native MCP read tool before claiming end-to-end connectivity.',flush=True)
last=0
try:
    while True:
        server.poll_blocking(timeout=.05)
        if time.monotonic()-last>.4:
            bridge['poll_stage']();last=time.monotonic()
finally:
    server.stop()

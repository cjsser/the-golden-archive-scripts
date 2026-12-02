"""Live exhibition bridge. Run inside Blender's Python console:
exec(compile(open(r'D:/codingclassfinal/ballondor/blender/stage_bridge.py', encoding='utf8').read(), 'stage_bridge.py', 'exec'))
Only reads the local exhibition's bounded stage state. Never executes HTTP code.
"""
import bpy, json, math, urllib.request, pathlib, time, os

STAGE_URL=os.getenv('BALLON_STAGE_URL','http://127.0.0.1:8765/api/stage')
LAST_STATE={}

def apply_stage(state):
    mode='points' if state.get('mode')=='points' else 'solid'
    decade=state.get('decade','all')
    selected=state.get('selectedPlayer')
    rotation=state.get('rotation',0)
    try:
        if isinstance(rotation,dict):rotation=rotation.get('y',0)
        if isinstance(rotation,list):rotation=rotation[1] if len(rotation)>1 else 0
        rotation=max(-1000,min(1000,float(rotation)))
    except (ValueError,TypeError):rotation=0
    for name in ['Trophy','Trophy_Dense_Points']:
        obj=bpy.data.objects.get(name)
        if obj:obj.rotation_euler.z=rotation
    for name,ispoints in [('TROPHY_SOLID',False),('TROPHY_POINTS',True)]:
        collection=bpy.data.collections.get(name)
        if collection:
            for obj in collection.objects:
                hidden=(mode=='points')!=ispoints
                obj.hide_render=hidden
                obj.hide_set(hidden)
    collection=bpy.data.collections.get('PLAYER_ARCHIVE')
    selected_geometry=None
    if collection:
        for obj in collection.objects:
            visible=True
            if 'decade' in obj and decade not in ('all',None,''):
                try:visible=int(obj['decade'])==int(decade)
                except (ValueError,TypeError):pass
            display=obj.get('display_mode')
            if display in ('solid','points'):visible=visible and display==mode
            obj.hide_render=not visible
            obj.hide_set(not visible)
            if 'player_id' in obj:
                obj.color=(1,.7,.2,1) if obj['player_id']==selected else (1,1,1,1)
                obj['selected_in_interface']=obj['player_id']==selected
                obj.select_set(bool(visible and obj['player_id']==selected))
                if visible and obj['player_id']==selected and display==mode:
                    selected_geometry=obj
    if selected_geometry:
        bpy.context.view_layer.objects.active=selected_geometry
    scene=bpy.context.scene
    scene['web_stage_mode']=mode
    scene['web_stage_player']=selected or ''
    scene['web_stage_decade']=str(decade)
    scene['web_stage_updated_at']=str(state.get('updatedAt',''))
    bpy.context.view_layer.update()
    return {'mode':mode,'selectedPlayer':selected,'decade':decade,'rotation':rotation}

def poll_stage():
    global LAST_STATE
    try:
        with urllib.request.urlopen(STAGE_URL,timeout=.6) as response:
            data=response.read(8192)
        state=json.loads(data)
        if 'stage' in state:state=state['stage']
        if state!=LAST_STATE:
            apply_stage(state);LAST_STATE=state
    except Exception:
        # Local service may be restarted independently of Blender.
        pass
    return .4

def start_bridge():
    # Only remove our earlier timer, preserving all other add-ons and timers.
    old=bpy.app.driver_namespace.get('ballondor_stage_timer')
    if old and bpy.app.timers.is_registered(old):bpy.app.timers.unregister(old)
    bpy.app.driver_namespace['ballondor_stage_timer']=poll_stage
    bpy.app.timers.register(poll_stage,first_interval=.2,persistent=True)
    print('Ballon d Or stage bridge active:',STAGE_URL)

if not bpy.app.background:start_bridge()

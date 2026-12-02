import bpy, pathlib, runpy, json
ROOT=pathlib.Path(__file__).resolve().parents[1]
bridge=runpy.run_path(str(ROOT/'blender/stage_bridge.py'))
bridge['apply_stage']({'mode':'points','decade':1960,'selectedPlayer':'lev-yashin','rotation':.7,'updatedAt':'validation'})
scene=bpy.context.scene
checks={
 'panels32':sum(1 for o in scene.objects if o.name.startswith(('Pentagon_','Hexagon_')))==32,
 'trophyRotates':abs(bpy.data.objects['Trophy'].rotation_euler.z-.7)<1e-5,
 'solidTrophyHidden':all(o.hide_render for o in bpy.data.collections['TROPHY_SOLID'].objects),
 'pointTrophyVisible':all(not o.hide_render for o in bpy.data.collections['TROPHY_POINTS'].objects),
 'otherDecadesHidden':all(o.hide_render for o in bpy.data.collections['PLAYER_ARCHIVE'].objects if 'decade' in o and o['decade']!=1960),
 'selectedPlayerTracked':scene.get('web_stage_player')=='lev-yashin',
 'reliefs48':sum(1 for o in scene.objects if o.name.startswith('Depth relief'))==48,
 'pointReliefs48':sum(1 for o in scene.objects if o.name.startswith('Relief points'))==48,
}
bridge['apply_stage']({'mode':'solid','decade':'all','selectedPlayer':None,'rotation':0})
checks['solidRestores']=all(not o.hide_render for o in bpy.data.collections['TROPHY_SOLID'].objects)
checks['pointReliefsHiddenInSolid']=all(o.hide_render for o in scene.objects if o.name.startswith('Relief points'))
result={'checks':checks,'passed':all(checks.values()),'scene':scene.name,'method':'Executed bpy scene and stage bridge in Blender 5.2.3','mcp':'Separate native MCP connectivity verification required'}
(ROOT/'research/blender-validation.json').write_text(json.dumps(result,indent=2),encoding='utf8')
print('BLENDER_VALIDATION',json.dumps(result))
assert result['passed'],result

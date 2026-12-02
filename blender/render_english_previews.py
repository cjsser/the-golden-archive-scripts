"""Render and audit the actual English museum; no image compositing."""
import bpy,pathlib,json,re,runpy,math
from mathutils import Vector
ROOT=pathlib.Path(__file__).resolve().parents[1]
OUT=ROOT/'public/models'
scene=bpy.context.scene
texts=[obj.data.body for obj in scene.objects if obj.type=='FONT']
bad=[text for text in texts if re.search(r'[\u3400-\u4dbf\u4e00-\u9fff]',text)]
assert not bad, 'Non-English CJK presentation labels found: '+repr(bad)
scene.cycles.device='CPU';scene.cycles.samples=40;scene.cycles.use_denoising=True
scene.render.resolution_x=1500;scene.render.resolution_y=1000;scene.render.resolution_percentage=100
bridge=runpy.run_path(str(ROOT/'blender/stage_bridge.py'))
cam=scene.camera
def aim(target):cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler()
def render(name):
 scene.render.filepath=str(OUT/name);bpy.ops.render.render(write_still=True)
bridge['apply_stage']({'mode':'solid','decade':'all','rotation':0})
cam.location=(37,-48,36);cam.data.type='PERSP';cam.data.lens=32;aim((0,0,0));render('museum-preview.png')
bridge['apply_stage']({'mode':'points','decade':'all','rotation':0})
render('museum-points-preview.png')
bridge['apply_stage']({'mode':'solid','decade':'all','selectedPlayer':'stanley-matthews','rotation':0})
anchor=bpy.data.objects.get('Relief anchor · stanley-matthews')
if anchor:
 position=anchor.location.copy();cam.location=position+Vector((-7.8,-2.0,1.55));cam.data.lens=47;aim(position+Vector((0,0,-.6)));scene.view_settings.exposure=-.65;render('museum-detail-preview.png')
 bridge['apply_stage']({'mode':'points','decade':'all','selectedPlayer':'stanley-matthews','rotation':0})
 render('museum-detail-points-preview.png')
result={'language':'English','fontObjectsAudited':len(texts),'cjkLabels':bad,'archiveRange':scene.get('archive_range'),'renderEngine':'Cycles CPU','previewFiles':['museum-preview.png','museum-points-preview.png','museum-detail-preview.png','museum-detail-points-preview.png'],'labelExamples':texts[:5]}
(ROOT/'research/blender-english-audit.json').write_text(json.dumps(result,indent=2,ensure_ascii=False),encoding='utf8')
print('ENGLISH_PRESENTATION_AUDIT',json.dumps(result,ensure_ascii=True))

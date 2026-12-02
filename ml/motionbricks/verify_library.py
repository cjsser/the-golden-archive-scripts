import json
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation as R
from PIL import Image,ImageDraw,ImageFont
root=Path(__file__).resolve().parent.parent/'motionbricks-output'
library=json.loads((root/'library.json').read_text());sk=library['skeleton'];names=sk['jointNames'];parents=sk['parents'];rest=np.array(sk['restPositions'])
keep=['Hips','Spine1','Spine2','Chest','Neck1','Neck2','Head','LeftShoulder','LeftArm','LeftForeArm','LeftHand','RightShoulder','RightArm','RightForeArm','RightHand','LeftLeg','LeftShin','LeftFoot','LeftToeBase','RightLeg','RightShin','RightFoot','RightToeBase']
def fk(frame):
 pos=[];rot=[]
 for i,parent in enumerate(parents):
  q=R.from_quat(frame['rotations'][i]);pos.append(np.array(frame['root']) if parent<0 else pos[parent]+rot[parent].apply(rest[i]));rot.append(q if parent<0 else rot[parent]*q)
 return np.array(pos)
font=ImageFont.truetype('C:/Windows/Fonts/arial.ttf',16)
canvas=Image.new('RGB',(1600,1600),'#101719');draw=ImageDraw.Draw(canvas);report={}
for row,(name,clip) in enumerate(library['clips'].items()):
 q=np.array([f['rotations'] for f in clip['frames']]);r=np.array([f['root'] for f in clip['frames']]);norm=np.linalg.norm(q,axis=-1)
 assert np.isfinite(q).all() and np.isfinite(r).all();assert np.abs(norm-1).max()<.001
 assert q.std(axis=0).max()>.01
 report[name]={'frames':len(q),'maxQuaternionNormError':float(np.abs(norm-1).max()),'rootMin':r.min(axis=0).tolist(),'rootMax':r.max(axis=0).tolist(),'rotationVariation':float(q.std(axis=0).max()),'loopRootGap':float(np.linalg.norm(r[0]-r[-1]))}
 for col,fraction in enumerate([0,.25,.5,.75]):
  fi=int((len(q)-1)*fraction);positions=fk(clip['frames'][fi]);x=col*400;y=row*200
  # Oblique projection keeps front and forward leg movement visible.
  vertices=np.column_stack([positions[:,0]*.7+positions[:,2]*.7,-positions[:,1]])*90+[x+200,y+185]
  draw.text((x+10,y+6),f'{name} / {fi/30:.2f}s',fill='white',font=font)
  for j,n in enumerate(names):
   par=parents[j]
   if n not in keep or par<0:continue
   a=vertices[par];b=vertices[j];color='#2eb5e3' if 'Left' in n else '#ff8b50' if 'Right' in n else '#faf0b8'
   draw.line([tuple(a),tuple(b)],fill=color,width=3);draw.ellipse((b[0]-2,b[1]-2,b[0]+2,b[1]+2),fill='white')
(root/'validation.json').write_text(json.dumps(report,indent=2));canvas.save(root/'generated-motion-review.png');print(json.dumps(report,indent=2))

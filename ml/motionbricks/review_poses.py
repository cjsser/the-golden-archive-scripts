import json,sys
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation as R
from PIL import Image,ImageDraw,ImageFont
root=Path(__file__).resolve().parent.parent/'motionbricks-output'
data=json.loads((root/'authored-targets.json').read_text())
names=data['skeleton']['jointNames'];parents=data['skeleton']['parents']
keep=['Hips','Spine1','Spine2','Chest','Neck1','Neck2','Head','LeftShoulder','LeftArm','LeftForeArm','LeftHand','RightShoulder','RightArm','RightForeArm','RightHand','LeftLeg','LeftShin','LeftFoot','LeftToeBase','RightLeg','RightShin','RightFoot','RightToeBase']
def fk(p):
 pos=[];rot=[]
 for i,parent in enumerate(parents):
  q=R.from_quat(p[i,3:]);pos.append(p[i,:3] if parent<0 else pos[parent]+rot[parent].apply(p[i,:3]));rot.append(q if parent<0 else rot[parent]*q)
 return np.array(pos)
font=ImageFont.truetype('C:/Windows/Fonts/arial.ttf',18)
canvas=Image.new('RGB',(1600,1200),'#101719');draw=ImageDraw.Draw(canvas)
for index,(name,poses) in enumerate(data['actions'].items()):
 row,col=divmod(index,4);x,y=col*400,row*600
 draw.text((x+12,y+10),name,fill='white',font=font)
 p=fk(np.array(poses[min(1,len(poses)-1)]));
 for projection in range(2):
  origin=np.array([x+200,y+285+projection*280]);vertices=np.column_stack([p[:,0] if projection==0 else p[:,2],-p[:,1]])*125+origin
  draw.text((x+10,y+40+projection*280),'front' if projection==0 else 'side',fill='#879aa3',font=font)
  for j,n in enumerate(names):
   par=parents[j]
   if n not in keep or par<0:continue
   a=vertices[par];b=vertices[j];color='#2eb5e3' if 'Left' in n else '#ff8b50' if 'Right' in n else '#faf0b8'
   draw.line([tuple(a),tuple(b)],fill=color,width=4);draw.ellipse((b[0]-3,b[1]-3,b[0]+3,b[1]+3),fill='white')
canvas.save(root/'authored-poses-review.png')

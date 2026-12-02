from pathlib import Path
import sys,json,numpy as np
from PIL import Image,ImageDraw
WORK=Path(__file__).resolve().parent;sys.path.insert(0,r'C:\Users\janch\Documents\Codex\2026-11-05\g\work\anatomy-repair\surface-review');from render_surfaces import source_mesh as base_source_mesh,render,font
from build_ball_assets import load
def source_mesh(path):
 parts=base_source_mesh(path);doc,binary,acc=load(path)
 for i,pr in enumerate(doc['meshes'][0]['primitives']):
  if 'COLOR_0' not in pr['attributes']:continue
  v,f,uv,tex=parts[i];c=acc(pr['attributes']['COLOR_0'])[:,:3];fc=c[f].mean(1);fc=np.where(fc<=.0031308,fc*12.92,1.055*np.maximum(fc,0)**(1/2.4)-.055);dim=int(np.ceil(np.sqrt(len(f))));tex=np.zeros((dim,dim,3),dtype='uint8');tex.reshape(-1,3)[:len(f)]=np.clip(fc*255,0,255).astype('uint8');vv=v[f].reshape(-1,3);ff=np.arange(len(vv)).reshape(-1,3);uv=np.repeat(np.c_[(np.arange(len(f))%dim+.5)/dim,(np.arange(len(f))//dim+.5)/dim],3,axis=0);parts[i]=(vv,ff,uv,tex)
 return parts
ROOT=Path(r'D:\codingclassfinal\ballondor\public');data=json.loads((WORK/'index.json').read_text());balls=[(n,r)for n,r in data['items'].items() if r['hasSourceBall']];size=280;reviews=WORK/'review';reviews.mkdir(exist_ok=True)
for start in range(0,len(balls),3):
 batch=balls[start:start+3];sheet=Image.new('RGB',(size*5,(size+55)*len(batch)),(18,23,20));d=ImageDraw.Draw(sheet)
 for row,(name,r)in enumerate(batch):
  orig=source_mesh(ROOT/r['sourceModelUrl'].lstrip('/'));ex=source_mesh(WORK/r['assets']['ballGLB']);imgs=[render(orig,[a[0]for a in orig],.5,size),render(ex,[a[0]for a in ex],0,size),render(ex,[a[0]for a in ex],np.pi/2,size),render(ex,[a[0]for a in ex],np.pi,size)]
  raw=json.loads((ROOT/r['pointSourceUrl'].lstrip('/')).read_text());mask=np.fromfile(WORK/r['assets']['pointMask'],dtype='u1').astype(bool);p=np.array(raw['positions']).reshape(-1,3)[mask]-r['center'];c=np.array(raw['colors']).reshape(-1,3)[mask];arr=np.full((size,size,3),[24,29,27],dtype='uint8');scale=(size-50)/(2*r['radiusMax']);order=np.argsort(p[:,2]);rgb=np.clip(np.where(c<=.0031308,c*12.92,1.055*c**(1/2.4)-.055)*255,0,255).astype('uint8')
  for i in order:
   x=int(size/2+p[i,0]*scale);y=int(size/2-p[i,1]*scale)
   if 0<=x<size and 0<=y<size:arr[max(0,y-1):min(size,y+2),max(0,x-1):min(size,x+2)]=rgb[i]
  imgs.append(Image.fromarray(arr));labels=['SOURCE SCULPTURE','EXTRACTED / FRONT','EXTRACTED / SIDE','EXTRACTED / BACK','ORIGINAL POINT MASK']
  for col,(im,label)in enumerate(zip(imgs,labels)):
   x=col*size;y=row*(size+55);sheet.paste(im,(x,y));d.text((x+6,y+size+2),label,font=font(12),fill='#c8bea0')
  d.text((8,row*(size+55)+size+24),name+' / '+str(r['ballVertexCount'])+' vertices / shared boundary '+str(r['sharedBoundaryVertexCount']),font=font(14),fill='#eee2c7')
 sheet.save(reviews/f'balls-{start//3+1:02}.jpg',quality=94)
# Exact fused case: original and body-only around the boot and ball.
r=data['items']['ronaldo'];original=source_mesh(ROOT/r['sourceModelUrl'].lstrip('/'));v,f,uv,tex=original[0];fm=np.fromfile(WORK/r['assets']['faceMask'],dtype='u1').astype(bool);body=[(v,f[~fm],uv,tex)];cap=source_mesh(WORK/r['bodyClosure']['url']);body.extend([(cv+np.array(r['bodyClosure']['center']),cf,cu,ct)for cv,cf,cu,ct in cap]);center=np.array(r['center']);sheet=Image.new('RGB',(550*4,600),(18,23,20));d=ImageDraw.Draw(sheet)
for col,(part,angle,label)in enumerate([(original,0,'SOURCE / FRONT'),(body,0,'BODY AFTER EXTRACTION'),(original,np.pi/2,'SOURCE / SIDE'),(body,np.pi/2,'BODY AFTER EXTRACTION')]):
 rot=np.array([[np.cos(angle),0,-np.sin(angle)],[0,1,0],[np.sin(angle),0,np.cos(angle)]]);c=center@rot.T;bounds=(c-np.array([.43,.24,.5]),c+np.array([.43,.52,.5]));im=render(part,[a[0]for a in part],angle,550,bounds=bounds);sheet.paste(im,(550*col,30));d.text((550*col+8,8),label,font=font(17),fill='#eee2c7')
sheet.save(reviews/'ronaldo-fused-detail.jpg',quality=95)


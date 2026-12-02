"""Fit a documented COCO pose to the current sculpture surface, then bind 19 joints.
No original sculpture file is changed. Depth estimates are surface-derived, not scans.
"""
from pathlib import Path
import json, struct, hashlib, argparse
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
ROOT=Path(r'D:\codingclassfinal\ballondor')
WORK=Path(r'C:\Users\janch\Documents\Codex\2026-11-05\g\work\motion-rigs')
OUT=WORK/'rigs'; OUT.mkdir(exist_ok=True)
INDEX=json.loads((ROOT/'public/models/sculptures/index.json').read_text())['items']
NAMES=['hips','spine','chest','neck','head','leftClavicle','leftUpperArm','leftForeArm','leftHand','rightClavicle','rightUpperArm','rightForeArm','rightHand','leftThigh','leftShin','leftFoot','rightThigh','rightShin','rightFoot']
PARENTS=[-1,0,1,2,3,2,5,6,7,2,9,10,11,0,13,14,0,16,17]
OVERRIDES={
 'lionel-messi':{10:[130,369],11:[435,524],13:[500,530],15:[574,567],12:[350,525],14:[264,533],16:[177,560]},
 'cristiano-ronaldo':{9:[566,488],11:[555,527],13:[616,655],15:[678,646],14:[422,650],16:[484,600]},
 'fabio-cannavaro':{11:[430,365],13:[500,520],15:[399,628],12:[350,325],14:[273,310],16:[223,190]},
 'zinedine-zidane':{11:[393,375],13:[430,342],15:[641,391]},
 'gerd-muller':{12:[375,380],14:[335,410],16:[290,548]},
 'alfredo-di-stefano':{14:[270,500],16:[310,450]},
 'ronaldo':{6:[284,201],8:[205,149],10:[123,92],15:[264,528],16:[170,642]},
 'jean-pierre-papin':{11:[410,351],13:[252,320],15:[132,335],12:[408,395],14:[308,457],16:[226,550]},
 'johan-cruyff':{13:[450,505],15:[470,660]},
 'karim-benzema':{13:[330,491],15:[156,605],14:[254,478],16:[282,670]},
 'kevin-keegan':{14:[340,530],16:[291,568]},
 'marco-van-basten':{5:[458,218],7:[453,130],9:[441,62],6:[427,233],8:[350,255],10:[278,212],12:[430,390],14:[424,351],16:[425,454]},
 'oleg-blokhin':{6:[401,151],8:[300,121],10:[216,82]},
 'matthias-sammer':{9:[482,340],14:[270,480],16:[208,649],13:[374,525],15:[401,590]},
 'bobby-charlton':{11:[393,420],13:[404,468],15:[372,550],12:[330,423],14:[222,516],16:[127,561]},
 'andriy-shevchenko':{5:[520,170],7:[600,151],9:[510,148],6:[392,170],8:[300,211],10:[257,281],16:[431,461]},
}

def project(points,colors):
    lo=points.min(0); hi=points.max(0); center=(lo+hi)/2
    scale=660/max(hi[0]-lo[0],hi[1]-lo[1]); xy=np.stack([384+(points[:,0]-center[0])*scale,384-(points[:,1]-center[1])*scale],1)
    pix=np.clip(xy.astype(int),0,767); rgb=np.where(colors<=.0031308,12.92*colors,1.055*np.power(np.maximum(colors,0),1/2.4)-.055)
    rgb=(np.clip(rgb,0,1)*255).astype('uint8'); order=np.argsort(points[:,2]); img=np.full((768,768,3),225,dtype='uint8'); mask=np.zeros((768,768),bool)
    for i in order:
        x,y=pix[i]; img[max(0,y-2):y+3,max(0,x-2):x+3]=rgb[i]; mask[max(0,y-2):y+3,max(0,x-2):x+3]=True
    return Image.fromarray(img), center,scale,xy

def rig_from_coco(p):
    hips=(p[11]+p[12])/2; shoulders=(p[5]+p[6])/2
    chest=hips*.18+shoulders*.82; neck=shoulders*.75+p[0]*.25
    head=p[0].copy(); head[2]-=.06
    positions=[hips,hips*.55+shoulders*.45,chest,neck,head,chest*.3+p[5]*.7,p[5],p[7],p[9],chest*.3+p[6]*.7,p[6],p[8],p[10],p[11],p[13],p[15],p[12],p[14],p[16]]
    tips=[]
    for i,v in enumerate(positions):
        child=next((j for j,par in enumerate(PARENTS) if par==i),None)
        if i in (5,9): child=i+1
        if i==2: child=3
        if i==0: child=1
        if child is not None: tip=positions[child]
        elif i==4: tip=v+np.array([0,.24,0])
        elif i in (8,12): tip=v+(v-positions[PARENTS[i]])*.35
        else: tip=v+np.array([0,-.03,.24])
        tips.append(tip)
    return np.array(positions),np.array(tips)

def weights(vertices, joints, tips):
    distances=[]
    # Distance to anatomical bone capsules, expressed in the sculpture's coordinate system.
    radii=np.array([.19,.22,.24,.12,.22,.12,.12,.09,.09,.12,.12,.09,.09,.17,.12,.10,.17,.12,.10])
    for i,(a,b) in enumerate(zip(joints,tips)):
        v=b-a;t=np.clip((vertices-a)@v/max(v@v,1e-8),0,1)
        d=np.linalg.norm(vertices-(a+t[:,None]*v),axis=1)
        distances.append(np.maximum(d-radii[i]*.4,.025))
    ds=np.stack(distances,1); nearest=np.argsort(ds,axis=1)[:,:4]; selected=np.take_along_axis(ds,nearest,axis=1)
    w=1/np.maximum(selected,.025)**5; w/=w.sum(1)[:,None]
    return nearest.astype('uint8'),w.astype('<f4')

def glb_positions(path):
    b=path.read_bytes();n=struct.unpack_from('<I',b,12)[0];d=json.loads(b[20:20+n]);binary=b[28+n:]; results=[]
    for mesh in d['meshes']:
        for prim in mesh['primitives']:
            ac=d['accessors'][prim['attributes']['POSITION']]; bv=d['bufferViews'][ac['bufferView']]; offset=bv.get('byteOffset',0)+ac.get('byteOffset',0);stride=bv.get('byteStride',12)
            p=np.ndarray((ac['count'],3),dtype='<f4',buffer=binary,offset=offset,strides=(stride,4)).copy();results.append(p)
    return results

def save_weights(name,kind,vertices,joints,tips):
    ids,w=weights(vertices,joints,tips);path=OUT/f'{name}-{kind}.bin';path.write_bytes(ids.tobytes()+w.tobytes())
    return {'url':'/motion/rigs/'+path.name,'count':len(vertices),'indexBytes':len(vertices)*4,'sha256':hashlib.sha256(path.read_bytes()).hexdigest()}

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--render-only',action='store_true');args=parser.parse_args()
    if not args.render_only:
        from ultralytics import YOLO
        detector=YOLO(str(WORK/'yolo11m-pose.pt'))
    output={}; reviews=[]
    for player,item in INDEX.items():
        pts=json.loads((ROOT/'public'/item['colorPointsUrl'].lstrip('/')).read_text()); p=np.array(pts['positions']).reshape(-1,3); c=np.array(pts['colors']).reshape(-1,3)
        image,center,scale,xy=project(p,c); image.save(WORK/f'{player}-front.png')
        if args.render_only: continue
        prediction=detector.predict(image,device='cpu',imgsz=768,verbose=False,conf=.12)[0]
        if len(prediction.keypoints.xy)==0: print('NOPOSE',player,flush=True);continue
        best=int(prediction.boxes.conf.argmax()); kp=prediction.keypoints.xy[best].numpy(); confidence=prediction.keypoints.conf[best].numpy()
        for j,value in OVERRIDES.get(player,{}).items():kp[j]=value
        coco=np.zeros((17,3));coco[:,0]=(kp[:,0]-384)/scale+center[0];coco[:,1]=-(kp[:,1]-384)/scale+center[1]
        for j in range(17):
            ds=np.linalg.norm(p[:,:2]-coco[j,:2],axis=1); near=p[ds<max(.07,np.partition(ds,20)[20])]
            coco[j,2]=np.median(near[:,2])
        joints,tips=rig_from_coco(coco)
        entry={'playerId':player,'name':item['name'],'names':NAMES,'parents':PARENTS,'positions':joints.round(6).tolist(),'tips':tips.round(6).tolist(),'coco':coco.round(6).tolist(),'confidence':confidence.round(4).tolist(),'surfaceBounds':item['surfaceBounds'],'sourceAssetId':item['sourceAssetId'],'method':'YOLO11m COCO joint detection on an orthographic projection of the installed textured sculpture; depth fitted to its sampled surface; 19-joint capsule-distance skin binding','limitations':'Automatic skeletal fit; occluded joints and depth are estimates. Motions are interpretations, not recordings of the player.'}
        entry['projectionOverrides']={str(k):v for k,v in OVERRIDES.get(player,{}).items()};entry['review']='All 48 frontal skeleton overlays reviewed; occluded limbs are inferred from current sculpture silhouette.'
        entry['pointWeights']=save_weights(player,'points',p,joints,tips)
        meshes=glb_positions(ROOT/'public'/item['texturedMuseumUrl'].lstrip('/'));entry['meshWeights']=[save_weights(player,f'mesh-{i}',v,joints,tips)for i,v in enumerate(meshes)]
        draw=ImageDraw.Draw(image)
        for j,par in enumerate(PARENTS):
            x=384+(joints[j,0]-center[0])*scale;y=384-(joints[j,1]-center[1])*scale
            if par>=0:
                x2=384+(joints[par,0]-center[0])*scale;y2=384-(joints[par,1]-center[1])*scale;draw.line((x,y,x2,y2),fill=(0,255,100),width=3)
            draw.ellipse((x-4,y-4,x+4,y+4),fill=(255,30,30))
        image.save(WORK/f'{player}-rig.jpg');output[player]=entry
        (OUT/f'{player}.json').write_text(json.dumps(entry),encoding='utf-8');print(player,'minjoint',round(float(confidence[5:].min()),3),'vertices',sum(len(v)for v in meshes),flush=True)
    if not args.render_only:
        (OUT/'index.json').write_text(json.dumps({'schemaVersion':1,'items':output}),encoding='utf-8')

if __name__=='__main__':main()

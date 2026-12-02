"""Limit automatic cross-influence across Messi's torso/shoulder boundaries."""
from pathlib import Path
import sys,json
import numpy as np
BASE=Path(__file__).resolve().parent
sys.path.insert(0,str(BASE.parent/'messi-neutral-rebuild-20261119/scripts'))
from glb_tools import *
def smooth(x,a,b):
    t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
def revised(p,ids,w):
    old=np.zeros((len(p),52),dtype=np.float64)
    np.add.at(old,(np.arange(len(p))[:,None],ids),w)
    x,y,z=p.T;ax=abs(x)
    # Anatomical trunk support is continuous across the four spinal levels.
    levels=[-.06,.18,.37,.58];core=np.zeros((len(p),52))
    core[:,0]=1
    for i in range(3):
        t=smooth(y,levels[i],levels[i+1]);core[:,i]*=1-t;core[:,i+1]=t
    candidate=old.copy()
    # An upper arm is allowed to drive the sleeve and lateral armpit, not sternum.
    arm_limit=smooth(ax,.17,.34)*smooth(y,.35,.51)
    clavicle_limit=np.clip(.42*smooth(ax,.07,.24)*smooth(y,.40,.62)+.48*smooth(ax,.18,.34),0,1)
    for side,shoulder,arm,sign in [('Left',6,7,1),('Right',25,26,-1)]:
        ipsilateral=smooth(sign*x,-.025,.025)
        candidate[:,shoulder]=np.minimum(candidate[:,shoulder],clavicle_limit*ipsilateral)
        candidate[:,arm]=np.minimum(candidate[:,arm],arm_limit*ipsilateral)
    candidate[:,44]*=1-smooth(y,-.04,.07)
    candidate[:,48]*=1-smooth(y,-.04,.07)
    # Reassign released influence to the trunk rather than renormalising the arm.
    candidate[:,:4]=0
    remainder=np.clip(1-candidate.sum(1),0,1)
    candidate+=core*remainder[:,None]
    # Keep head, forearms, hands, legs and the far sleeve exactly as supplied.
    shoulder_height=smooth(y,.28,.44)
    boundary_start=.24-.10*shoulder_height
    boundary_end=.37-.05*shoulder_height
    mask=smooth(y,-.10,.02)*(1-smooth(y,.59,.685))*(1-smooth(ax,boundary_start,boundary_end))
    new=old+(candidate-old)*mask[:,None]
    top=np.argsort(new,axis=1)[:,-4:][:,::-1]
    weights=np.take_along_axis(new,top,axis=1);weights/=weights.sum(1,keepdims=True)
    return top.astype('u1'),weights.astype('<f4'),mask,old,new
report=[]
for group in ['neutral-v2','museum-v3']:
    before=BASE/'before/motion'/group/'lionel-messi';out=BASE/'public/motion'/group/'lionel-messi'
    spec=json.loads((before/'rig.json').read_text());doc,blob=read_glb(before/'neutral.glb')
    inputs=[]
    for primitive,item in zip(primitives(doc),spec['meshWeights']):
        inputs.append((accessor(doc,blob,primitive['attributes']['POSITION']),item))
    points=json.loads((before/'points.json').read_text())
    inputs.append((np.asarray(points['positions']).reshape(-1,3),spec['pointWeights']))
    for p,item in inputs:
        raw=(before/Path(item['url']).name).read_bytes();n=item['count']
        ids=np.frombuffer(raw,dtype='u1',count=n*4).reshape(-1,4)
        w=np.frombuffer(raw,dtype='<f4',offset=item['indexBytes']).reshape(-1,4)
        ni,nw,mask,old,new=revised(p,ids,w)
        # Outside the correction envelope, preserve weights and joint order bytewise.
        untouched=mask==0;ni[untouched]=ids[untouched];nw[untouched]=w[untouched]
        (out/Path(item['url']).name).write_bytes(ni.tobytes()+nw.tobytes())
        abdomen=(abs(p[:,0])<.18)&(p[:,1]>.08)&(p[:,1]<.28)
        chest=(abs(p[:,0])<.10)&(p[:,1]>.35)&(p[:,1]<.55)
        report.append({'model':group,'file':Path(item['url']).name,'count':n,'changed':int((mask>0).sum()),'unchangedOutsideEnvelope':bool(np.array_equal(ni[untouched],ids[untouched])and np.array_equal(nw[untouched],w[untouched])),
          'abdomenThighWeightBefore':float(old[abdomen][:,[44,48]].sum(1).max()),'abdomenThighWeightAfter':float(new[abdomen][:,[44,48]].sum(1).max()),
          'sternumShoulderWeightMeanBefore':float(old[chest][:,[6,7,25,26]].sum(1).mean()),'sternumShoulderWeightMeanAfter':float(new[chest][:,[6,7,25,26]].sum(1).mean())})
    spec['anatomyRevision']='2026-11-19 frontal-neutral / torso weight refinement'
    spec['weightMethod']='Independent Meshy weights with localized thorax, clavicle and abdominal influence correction. Original shape and all joint positions preserved.'
    (out/'rig.json').write_text(json.dumps(spec,indent=2))
(BASE/'proof/refinement.json').write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2))

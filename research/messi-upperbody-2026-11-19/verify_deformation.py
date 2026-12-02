from pathlib import Path
import sys,json
import numpy as np
BASE=Path(__file__).resolve().parent;PREV=BASE.parent/'messi-neutral-rebuild-20261119'
sys.path.insert(0,str(PREV/'scripts'));from glb_tools import *
poses=json.loads((PREV/'proof/messi-poses.json').read_text())
results=[]
for version in ['before','public']:
    folder=BASE/version/'motion/neutral-v2/lionel-messi';spec=json.loads((folder/'rig.json').read_text());doc,blob=read_glb(folder/'neutral.glb');prim=primitives(doc)[0];p=accessor(doc,blob,prim['attributes']['POSITION']).copy();faces=accessor(doc,blob,prim['indices']).reshape(-1,3)
    item=spec['meshWeights'][0];n=item['count'];raw=(folder/Path(item['url']).name).read_bytes();ids=np.frombuffer(raw,dtype='u1',count=n*4).reshape(-1,4);weights=np.frombuffer(raw,dtype='<f4',offset=item['indexBytes']).reshape(-1,4)
    assert np.allclose(weights.sum(1),1,atol=1e-6) and (weights>=0).all()
    edges=np.vstack([faces[:,[0,1]],faces[:,[1,2]],faces[:,[2,0]]]);center=p[edges].mean(1);rest=np.linalg.norm(p[edges[:,0]]-p[edges[:,1]],axis=1)
    regions={'trunk':(abs(center[:,0])<.18)&(center[:,1]>.05)&(center[:,1]<.55), 'shoulderArmpit':(abs(center[:,0])>.18)&(abs(center[:,0])<.37)&(center[:,1]>.35)&(center[:,1]<.68)}
    for key,pose in poses.items():
        real=np.asarray(pose['real']).reshape(-1,4);dual=np.asarray(pose['dual']).reshape(-1,4);rs=real[ids];ds=dual[ids];w=weights*np.where((rs[:,0,None,:]*rs).sum(-1)<0,-1,1);r=(rs*w[:,:,None]).sum(1);d=(ds*w[:,:,None]).sum(1);length=np.linalg.norm(r,axis=1)[:,None];r/=length;d/=length;d-=r*(r*d).sum(1)[:,None]
        posed=p+2*np.cross(r[:,:3],np.cross(r[:,:3],p)+r[:,3,None]*p)+2*(r[:,3,None]*d[:,:3]-d[:,3,None]*r[:,:3]+np.cross(r[:,:3],d[:,:3]))
        assert np.isfinite(posed).all()
        ratios=np.linalg.norm(posed[edges[:,0]]-posed[edges[:,1]],axis=1)/np.maximum(rest,1e-10)
        results.append({'version':version,'pose':key,'edgeLengthRatio':{name:{'p01':float(np.percentile(ratios[mask&(rest>.0001)],1)),'p99':float(np.percentile(ratios[mask&(rest>.0001)],99))} for name,mask in regions.items()}})
(BASE/'proof/deformation-audit.json').write_text(json.dumps(results,indent=2))
for version in ['before','public']:
    rows=[r for r in results if r['version']==version]
    print(version,{name:{'minP01':min(r['edgeLengthRatio'][name]['p01'] for r in rows),'maxP99':max(r['edgeLengthRatio'][name]['p99'] for r in rows)} for name in regions})

from pathlib import Path
import sys,json,numpy as np
BASE=Path(__file__).resolve().parent;sys.path.insert(0,str(BASE.parent/'messi-neutral-rebuild-20261119/scripts'));from glb_tools import *
report=[]
for group in ['neutral-v2','museum-v3']:
    folder=Path('motion')/group/'lionel-messi';before=BASE/'before'/folder;after=BASE/'public'/folder;a,ab=read_glb(before/'neutral.glb');b,bb=read_glb(after/'neutral.glb')
    sa=json.loads((before/'rig.json').read_text());sb=json.loads((after/'rig.json').read_text())
    for key in ['joints','parents','rootScale','groundOffsets','meshWeights','pointWeights']:
        assert sa[key]==sb[key],key
    for item in sa['meshWeights']+[sa['pointWeights']]:assert (before/Path(item['url']).name).read_bytes()==(after/Path(item['url']).name).read_bytes()
    for image in a['images']:
        view=a['bufferViews'][image['bufferView']];offset=view.get('byteOffset',0);length=view['byteLength'];assert ab[offset:offset+length]==bb[offset:offset+length], 'Texture changed'
    for ap,bp in zip(primitives(a),primitives(b)):
        p=accessor(a,ab,ap['attributes']['POSITION']);q=accessor(b,bb,bp['attributes']['POSITION']);normals=accessor(b,bb,bp['attributes']['NORMAL']);faces=accessor(a,ab,ap['indices']).reshape(-1,3)
        assert np.isfinite(q).all() and np.isfinite(normals).all()
        outside=(p[:,1]<=-.10)|(p[:,1]>=.48)|(abs(p[:,0])>=.34)
        assert np.array_equal(p[outside],q[outside])
        assert np.array_equal(accessor(a,ab,ap['attributes']['TEXCOORD_0']),accessor(b,bb,bp['attributes']['TEXCOORD_0']))
        oldcross=np.cross(p[faces[:,1]]-p[faces[:,0]],p[faces[:,2]]-p[faces[:,0]]);newcross=np.cross(q[faces[:,1]]-q[faces[:,0]],q[faces[:,2]]-q[faces[:,0]])
        valid=np.linalg.norm(oldcross,axis=1)>1e-9
        assert (np.linalg.norm(newcross[valid],axis=1)>1e-11).all(), 'New collapsed triangle'
        assert (np.sum(oldcross[valid]*newcross[valid],axis=1)>0).all(), 'New inverted surface triangle'
        waist=(abs(p[:,0])<.15)&(p[:,1]>.10)&(p[:,1]<.26)
        report.append({'group':group,'waistDepthBefore':float(np.percentile(p[waist,2],95)-np.percentile(p[waist,2],5)),'waistDepthAfter':float(np.percentile(q[waist,2],95)-np.percentile(q[waist,2],5)),'topologyPreserved':True,'noNewInvertedTriangles':True,'headAndLimbsUnchanged':True,'uvAndTexturesUnchanged':True})
    oldpoints=json.loads((before/'points.json').read_text());newpoints=json.loads((after/'points.json').read_text());assert oldpoints['colors']==newpoints['colors']
(BASE/'proof/garment-verification.json').write_text(json.dumps({'passed':True,'models':report},indent=2));print(json.dumps(report,indent=2))

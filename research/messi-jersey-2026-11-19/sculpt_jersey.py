"""Refit the waist and transfer geometric cloth relief from another archive jersey.

Keeps Messi's topology, UVs, textures, skin weights, joints, head and limbs.
The transferred signal is a local surface-height field, never another player's mesh.
"""
from pathlib import Path
import sys,json,numpy as np
from scipy.interpolate import griddata,RegularGridInterpolator
from scipy.ndimage import gaussian_filter,gaussian_filter1d
BASE=Path(__file__).resolve().parent;PREV=BASE.parent/'messi-neutral-rebuild-20261119';ROOT=Path('D:/codingclassfinal/ballondor/public')
sys.path.insert(0,str(PREV/'scripts'));from glb_tools import *
def smooth(x,a,b):
    t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
def section_shape(p,ys):
    rows=[]
    for y in ys:
        s=p[abs(p[:,1]-y)<.025]
        rows.append([np.percentile(abs(s[:,0]),97),np.percentile(s[:,2],97),np.percentile(s[:,2],3)])
    a=gaussian_filter1d(np.asarray(rows),12,axis=0,mode='nearest')
    return a[:,0],(a[:,1]+a[:,2])/2,(a[:,1]-a[:,2])/2
refdoc,refblob=read_glb(ROOT/'motion/neutral-v2/cristiano-ronaldo/neutral.glb')
ref=np.concatenate([accessor(refdoc,refblob,p['attributes']['POSITION']) for p in primitives(refdoc)])
ref=ref[(ref[:,1]>-.07)&(ref[:,1]<.47)&(abs(ref[:,0])<.35)]
ys=np.linspace(-.04,.44,120);rx,cz,rz=section_shape(ref,ys)
angles=np.linspace(-np.pi,np.pi,193);height_grid,angle_grid=np.meshgrid(ys,angles,indexing='ij')
theta=np.arctan2(ref[:,0]/np.interp(ref[:,1],ys,rx),(ref[:,2]-np.interp(ref[:,1],ys,cz))/np.interp(ref[:,1],ys,rz))
radial=np.sqrt((ref[:,0]/np.interp(ref[:,1],ys,rx))**2+((ref[:,2]-np.interp(ref[:,1],ys,cz))/np.interp(ref[:,1],ys,rz))**2)
coords=np.column_stack([np.tile(ref[:,1],3),np.concatenate([theta-2*np.pi,theta,theta+2*np.pi])]);values=np.tile(radial,3)
field=griddata(coords,values,(height_grid,angle_grid),method='linear')
missing=~np.isfinite(field)
if missing.any():field[missing]=griddata(coords,values,(height_grid[missing],angle_grid[missing]),method='nearest')
# Broad torso shape is removed. Retain the irregular, directional cloth gathers.
clean_field=gaussian_filter(field,(1.5,1.2),mode=('nearest','wrap'))
relief=(clean_field-gaussian_filter(field,(18,12),mode=('nearest','wrap')))*np.interp(height_grid,ys,rz)
relief=.024*np.tanh(relief/.024)
sample=RegularGridInterpolator((ys,angles),relief,bounds_error=False,fill_value=0)
np.savez(BASE/'proof/reference-cloth-relief.npz',heights=ys,angles=angles,relief=relief)

def sculpt(p):
    p=np.asarray(p,dtype=np.float64);x,y,z=p.T;out=p.copy()
    # The old abdomen had almost constant depth. Retain room over the hip,
    # draw the waist inward, and return smoothly to the rib cage.
    envelope=smooth(y,-.10,-.025)*(1-smooth(y,.30,.48))*(1-smooth(abs(x),.25,.34))
    centre_z=-.005-.05*np.clip(y/.55,0,1)
    out[:,0]*=1-.075*envelope
    out[:,2]=centre_z+(z-centre_z)*(1-.235*envelope)-.004*envelope
    # Match the lower-shirt zones; Messi's original jersey hem is slightly lower.
    theta=np.arctan2(x/.225,(z-centre_z)/.166)
    detail=sample(np.column_stack([y+.035,theta]))
    # Two broad, asymmetric compression gathers complete the drape between
    # the fitted waist and hip seam. Their relief has a ridge and a soft return,
    # rather than uniform rings around the abdomen.
    def gather(curve,width,amplitude,left,right):
        distance=y-curve
        ridge=np.exp(-.5*(distance/width)**2)-.45*np.exp(-.5*((distance-width*1.7)/(width*1.35))**2)
        ends=smooth(x,left,left+.06)*(1-smooth(x,right-.06,right))
        return amplitude*ridge*ends
    front=smooth(z-centre_z,.025,.105)
    detail+=front*(gather(.165+.23*x+.13*(x+.06)**2,.013,.014,-.23,.17)+gather(.078-.25*x+.12*x*x,.013,.012,-.12,.24))
    cloth_mask=smooth(y,-.065,.015)*(1-smooth(y,.285,.405))*(1-smooth(abs(x),.24,.31))
    # Elliptical outward normal lets the wrinkles continue round the waist sides.
    normal=np.column_stack([out[:,0]/.21**2,np.zeros(len(p)),(out[:,2]-centre_z)/.14**2]);normal/=np.maximum(np.linalg.norm(normal,axis=1,keepdims=True),1e-12)
    out+=normal*(detail*cloth_mask)[:,None]
    return out.astype('<f4'),envelope,detail*cloth_mask

def normals_for(pos,faces):
    # Weld positional duplicates only for normals, preserving the original UV seams.
    _,inverse=np.unique(np.round(pos,6),axis=0,return_inverse=True)
    face_normals=np.cross(pos[faces[:,1]]-pos[faces[:,0]],pos[faces[:,2]]-pos[faces[:,0]])
    n=np.zeros((inverse.max()+1,3),dtype=np.float64)
    for k in range(3):np.add.at(n,inverse[faces[:,k]],face_normals)
    n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
    return n[inverse]

def preserve_slivers(old,new,faces):
    """Keep pre-existing almost-collinear hem triangles facing outward.

    A curved mapping can bend an almost-collinear triangle across its long
    edge. Locally linearize the sculpt across that tiny face, with a smooth
    neighbourhood blend. Coincident UV-seam vertices receive identical edits.
    """
    old64=old.astype(np.float64)
    oldcross=np.cross(old64[faces[:,1]]-old64[faces[:,0]],old64[faces[:,2]]-old64[faces[:,0]])
    lengths=np.linalg.norm(oldcross,axis=1)
    baseline=new.copy();repairs=set()
    for iteration in range(8):
        q=new.astype(np.float64)
        cross=np.cross(q[faces[:,1]]-q[faces[:,0]],q[faces[:,2]]-q[faces[:,0]])
        bad=np.where((lengths>1e-9)&(np.sum(oldcross*cross,axis=1)<=0))[0]
        if not len(bad):break
        for face_id in bad:
            ids=faces[face_id];centre=old64[ids].mean(0)
            longest=max(np.linalg.norm(old64[ids[(i+1)%3]]-old64[ids[i]]) for i in range(3))
            assert lengths[face_id]/longest**2<.03, 'Only near-collinear source triangles may be linearized'
            delta=old64-centre;distance=np.linalg.norm(delta,axis=1)
            radius=np.linalg.norm(delta[ids],axis=1).max()+.001
            blend=1-smooth(distance,radius,radius+.012)
            step=1e-4;offsets=np.eye(3)*step
            jacobian=((sculpt(centre+offsets)[0]-sculpt(centre-offsets)[0])/(2*step)).T
            affine=sculpt(centre[None])[0]+delta@jacobian.T
            corrected=q*(1-blend[:,None])+affine*blend[:,None]
            assert np.linalg.norm(corrected-q,axis=1).max()<.006, f'Local linearization changes too much: {face_id}, {np.linalg.norm(corrected-q,axis=1).max()}'
            new[:]=corrected.astype('<f4')
            q=new.astype(np.float64)
            repairs.add(int(face_id))
    else:raise AssertionError('Sliver repair did not converge')
    return {'repairedSlivers':len(repairs),'maxRepairDistance':float(np.linalg.norm(new-baseline,axis=1).max())}

reports=[]
for group in ['neutral-v2','museum-v3']:
    before=BASE/'before/motion'/group/'lionel-messi';dest=BASE/'public/motion'/group/'lionel-messi'
    doc,blob=read_glb(before/'neutral.glb')
    for prim in primitives(doc):
        p=accessor(doc,blob,prim['attributes']['POSITION']);old=p.copy();new,env,fold=sculpt(old)
        faces=accessor(doc,blob,prim['indices']).reshape(-1,3)
        slivers=preserve_slivers(old,new,faces);p[:]=new
        oldn=accessor(doc,blob,prim['attributes']['NORMAL']);newn=normals_for(new,faces)
        mask=smooth(old[:,1],-.12,-.06)*(1-smooth(old[:,1],.47,.51))*(1-smooth(abs(old[:,0]),.33,.36))
        normals=oldn*(1-mask[:,None])+newn*mask[:,None]
        invalid=np.linalg.norm(normals,axis=1)<1e-8;normals[invalid]=oldn[invalid]
        invalid=np.linalg.norm(normals,axis=1)<1e-8;normals[invalid]=[0,0,1]
        normals/=np.maximum(np.linalg.norm(normals,axis=1,keepdims=True),1e-12);oldn[:]=normals
        assert np.isfinite(normals).all()
        doc['accessors'][prim['attributes']['POSITION']].update(min=p.min(0).tolist(),max=p.max(0).tolist())
        untouched=(env==0)&(fold==0);assert np.array_equal(new[untouched],old[untouched])
        reports.append({'group':group,'vertices':len(p),'affectedVertices':int((~untouched).sum()),'maxDisplacement':float(np.linalg.norm(new-old,axis=1).max()),'maxClothRelief':float(abs(fold).max()),'unchangedOutsideTorso':True,**slivers})
    doc['asset'].setdefault('extras',{})['jerseyRefinement']='Waist refit and geometric cloth relief referenced from archive Cristiano Ronaldo jersey; Messi UV and kit retained.'
    write_glb(dest/'neutral.glb',doc,blob)
    if group=='neutral-v2':(dest/'neutral-backup.glb').write_bytes((dest/'neutral.glb').read_bytes())
    points=json.loads((before/'points.json').read_text());p=np.asarray(points['positions']).reshape(-1,3);new,_,_=sculpt(p);points['positions']=new.round(6).ravel().tolist();(dest/'points.json').write_text(json.dumps(points,separators=(',',':')))
    spec=json.loads((before/'rig.json').read_text());spec['anatomyRevision']='2026-11-19 fitted jersey and waist folds';spec['garmentRefinement']={'referencePlayer':'cristiano-ronaldo','scope':'Waist contour and static garment relief only','retained':'UV, kit texture, rig, limb proportions, latest torso weights'};(dest/'rig.json').write_text(json.dumps(spec,indent=2))
(BASE/'proof/sculpt-report.json').write_text(json.dumps(reports,indent=2));print(json.dumps(reports,indent=2))

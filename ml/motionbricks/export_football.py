"""Bake real MotionBricks SOMA inference into portable browser clips.

Football endpoint poses are authored here; the pretrained model generates their
in-between motion. These are interpretive animations, not captured player moves.
"""
import argparse, hashlib, json, logging, os, sys, time
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation as R

REPO = Path(__file__).resolve().parent
os.environ.setdefault('WARP_CACHE_PATH', str(REPO / '.warp-cache'))
import warp as wp
from motionbricks.io.usd import load_skeleton_from_usd
from motionbricks.io.utils import SOMA_SKELETON_PRIM_PATH, get_asset_file
from motionbricks.model.soma.engine import MotionBricksSOMAEngine
from motionbricks.model.soma.contract import SOMA_N1_FP32_ONNX_PATH
from motionbricks.model.config import MotionBricksInferenceConfig
from motionbricks.inference.builder import TensorRTBuildOptions

def world(pose, parents):
    positions, rotations = [], []
    for i, parent in enumerate(parents):
        local = R.from_quat(pose[i, 3:])
        if parent < 0:
            positions.append(pose[i,:3].copy()); rotations.append(local)
        else:
            positions.append(positions[parent]+rotations[parent].apply(pose[i,:3]))
            rotations.append(rotations[parent]*local)
    return np.asarray(positions), rotations

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--out',required=True);ap.add_argument('--inspect',action='store_true')
    ap.add_argument('--actions',default='kick,pass,jump,header,crouch,celebrate,save,run'); args=ap.parse_args()
    out=Path(args.out);out.mkdir(parents=True,exist_ok=True)
    wp.config.kernel_cache_dir=str(REPO/'.warp-cache')
    wp.init();wp.set_device('cuda:0')
    skeleton=load_skeleton_from_usd(get_asset_file('human','soma_base_skel_minimal_no_root.usd'),SOMA_SKELETON_PRIM_PATH)
    names=skeleton.joint_names; parents=[skeleton.joint_parent(i) for i in range(len(names))]
    lookup={n:i for i,n in enumerate(names)}; rest=skeleton.reference_local_transforms.numpy()
    neutral=rest.copy();neutral[0,[0,2]]=0
    positions,rots=world(neutral,parents)
    up=np.array([0,1,0.]);right=positions[lookup['RightLeg']]-positions[lookup['LeftLeg']];right[1]=0;right/=np.linalg.norm(right)
    forward=np.cross(right,up)
    # SOMA's anatomical right axis runs opposite the Euler bending axis.
    right=-right
    # Author a relaxed standing pose from the SOMA T-pose. No restricted
    # evaluation dataset clips are used by this exporter.
    for name,degrees in [('LeftArm',80),('RightArm',-80)]:
        j=lookup[name];_,qr=world(neutral,parents);parent=parents[j]
        desired=R.from_rotvec(forward*np.deg2rad(degrees))*qr[j]
        neutral[j,3:]=(qr[parent].inv()*desired).as_quat()
    def authored(changes=(),height=0.,lean=0.,side=0.):
        target=neutral.copy();target[0,:3]+=up*height+right*side
        for name,axis,degrees in [('Hips',forward,lean)]+[(n,axis,d) for n,axis,d in changes]:
            j=lookup[name]; _,qr=world(target,parents);parent=parents[j]
            desired=R.from_rotvec(np.asarray(axis)*np.deg2rad(degrees))*qr[j]
            target[j,3:]=(qr[parent].inv()*desired if parent>=0 else desired).as_quat()
        return target
    arms=lambda angle:[('LeftArm',forward,-angle),('RightArm',forward,angle)]
    presets={
      'kick':[authored([('RightLeg',right,25),('RightShin',right,65)]+arms(22)),authored([('RightLeg',right,-65),('RightShin',right,22)]+arms(35)),neutral],
      'pass':[authored([('RightLeg',right,12),('RightShin',right,30)]+arms(14)),authored([('RightLeg',right,-28),('RightShin',right,12),('RightLeg',up,-25)]+arms(20)),neutral],
      'jump':[authored([('LeftLeg',right,-25),('RightLeg',right,-25),('LeftShin',right,50),('RightShin',right,50)],height=-.14),authored([('LeftLeg',right,-15),('RightLeg',right,-15),('LeftShin',right,35),('RightShin',right,35)]+arms(80),height=.45),neutral],
      'header':[authored([('Chest',right,-12)]+arms(35),height=-.06),authored([('Chest',right,18),('Neck1',right,15)]+arms(70),height=.32),neutral],
      'crouch':[authored([('LeftLeg',right,-48),('RightLeg',right,-48),('LeftShin',right,95),('RightShin',right,95),('LeftFoot',right,-42),('RightFoot',right,-42),('Chest',right,20)]+arms(30),height=-.40),neutral],
      'celebrate':[authored(arms(90),height=.05),authored(arms(150),height=.18),neutral],
      'save':[authored([('LeftLeg',right,-22),('RightLeg',right,-22),('LeftShin',right,40),('RightShin',right,40)]+arms(40),height=-.10),authored(arms(130),height=.25,lean=32,side=-.35),neutral],
    }
    run_a=authored([('LeftLeg',right,-42),('LeftShin',right,65),('RightLeg',right,30),('RightShin',right,35),('LeftArm',right,35),('RightArm',right,-40),('LeftForeArm',right,-65),('RightForeArm',right,-65)],height=.03)
    run_b=authored([('RightLeg',right,-42),('RightShin',right,65),('LeftLeg',right,30),('LeftShin',right,35),('RightArm',right,35),('LeftArm',right,-40),('LeftForeArm',right,-65),('RightForeArm',right,-65)],height=.03)
    presets['run']=[run_a,run_b,run_a,run_b,neutral]
    restworld,_=world(rest,parents)
    skeletonjson={'jointNames':names,'parents':parents,'restPositions':np.round(rest[:,:3],6).tolist(),'restQuaternions':np.round(rest[:,3:],7).tolist(),'restWorld':np.round(restworld,6).tolist(),'upAxis':'Y','quaternionOrder':'XYZW','units':'metres'}
    (out/'skeleton.json').write_text(json.dumps(skeletonjson),encoding='utf-8')
    targets={a:[np.round(x,6).tolist() for x in values] for a,values in presets.items()}
    (out/'authored-targets.json').write_text(json.dumps({'skeleton':skeletonjson,'neutral':neutral.tolist(),'actions':targets}),encoding='utf-8')
    print('Skeleton',len(names),'joints; forward',forward,'neutral root',neutral[0,:3],flush=True)
    if args.inspect:return
    logging.basicConfig(level=logging.INFO)
    modelhash=hashlib.sha256(SOMA_N1_FP32_ONNX_PATH.read_bytes()).hexdigest()
    library={'version':1,'fps':30,'skeleton':skeletonjson,'clips':{},'provenance':{'engine':'NVlabs/MotionBricks','model':'SOMA RP v1 FP32','onnxSha256':modelhash,'source':'https://github.com/NVlabs/motionbricks','generated':True,'authoredInputsOnly':True,'note':'Authored football target poses from SOMA rest skeleton; pretrained MotionBricks generates in-between frames. No example motion dataset inputs. Not historical motion capture.'}}
    t0=time.time()
    with MotionBricksSOMAEngine(SOMA_N1_FP32_ONNX_PATH,cache_dir=REPO/'.trt-cache',bake_cuda_graph=False,build_options=TensorRTBuildOptions(workspace_size_bytes=1024**3,builder_optimization_level=1)) as engine,wp.ScopedStream(engine.stream):
        context=engine.create_input(skeleton);target=engine.create_input(skeleton);output=engine.create_output(skeleton)
        for action in args.actions.split(','):
            recent=np.repeat(neutral[None],4,axis=0);frames=[];segments=[]
            for endpoint in presets[action]:
                context.update_from_poses(wp.array(recent,dtype=wp.transform,device=engine.device),stream=engine.stream)
                target.update_from_poses(wp.array(endpoint[None],dtype=wp.transform,device=engine.device),stream=engine.stream)
                start=time.time();engine.generate_animation(context,target,output,config=MotionBricksInferenceConfig(allowed_token_counts=(10,12,14)))
                engine.synchronize();generated=output.poses[:output.num_frames].numpy();recent=generated[-4:].copy()
                segments.append({'frames':int(output.num_frames),'seconds':round(time.time()-start,4)})
                frames.extend(generated[1:] if frames else generated)
            frames=np.asarray(frames);finite=bool(np.isfinite(frames).all());assert finite
            clip={'id':action,'fps':30,'duration':len(frames)/30,'frameCount':len(frames),'frames':[{'root':np.round(f[0,:3].astype(float),6).tolist(),'rotations':np.round(f[:,3:].astype(float),7).tolist()} for f in frames], 'provenance':{'generated':True,'generator':'MotionBricks SOMA','targetAuthoring':'Football action key poses from SOMA rest skeleton; no sample dataset clips','segments':segments}}
            library['clips'][action]=clip
            (out/'library.json').write_text(json.dumps(library,separators=(',',':')),encoding='utf-8')
            print(action, len(frames),'frames',round(time.time()-t0,1),'seconds total',flush=True)
    (out/'generation-report.json').write_text(json.dumps({'elapsedSeconds':time.time()-t0,'clips':{k:{'frames':v['frameCount'],'duration':v['duration'],'segments':v['provenance']['segments']} for k,v in library['clips'].items()},'modelSha256':modelhash},indent=2),encoding='utf-8')

if __name__=='__main__':main()

import * as THREE from 'three';
// Anatomical local-joint retargeting and antipodal-safe dual-quaternion skinning.
const refinement={frames:'selected',softLimits:true,contactTwist:true,timeFiltering:true,terminalRange:true};
export function setAnatomyRefinementOptions(options={}){Object.assign(refinement,options);sharedClipCache.clear();}
const N=19,SOMA=['Hips','Spine2','Chest','Neck1','Head','LeftShoulder','LeftArm','LeftForeArm','LeftHand','RightShoulder','RightArm','RightForeArm','RightHand','LeftLeg','LeftShin','LeftFoot','RightLeg','RightShin','RightFoot'];
let rigs={},library=null,loading=null;const weightCache=new Map(),sharedClipCache=new Map();
const defenders=new Set(['fabio-cannavaro','franz-beckenbauer','matthias-sammer']);
const midfielders=new Set(['kaka','luis-suarez','johan-cruyff','pavel-nedved','ronaldinho','josef-masopust','gianni-rivera','michel-platini','lothar-matthaus','zinedine-zidane','luka-modric','rodri','luis-figo','ruud-gullit']);
const labels={kick:'Strike the ball',pass:'Short pass',jump:'Vertical leap',header:'Aerial header',crouch:'Low recovery',celebrate:'Celebration',save:'High save',run:'Running rhythm'};
// Source-pose review: the nearly straight planted knee must flex backwards.
// A small backwards error in a fitted rest pivot is not a valid flexion axis.
const hingeDirectionOverrides={'luka-modric':{14:-1},'michael-owen':{14:-1},'zinedine-zidane':{17:-1}};
export function getMotionProfile(id){let actions=id==='lev-yashin'?['save','jump','crouch']:defenders.has(id)?['header','pass','crouch']:midfielders.has(id)?['pass','run','jump']:['kick','header','celebrate'];if(['alfredo-di-stefano','bobby-charlton','jean-pierre-papin','fabio-cannavaro','marco-van-basten'].includes(id))actions=['kick','header','jump'];if(id==='lionel-messi')actions=['kick','celebrate','crouch'];if(id==='cristiano-ronaldo')actions=['celebrate','header','crouch'];if(['gerd-muller','zinedine-zidane'].includes(id))actions=['kick','pass','header'];if(id==='ronaldo')actions=['kick','run','pass'];return{playerId:id,rig:rigs[id]||null,actions:actions.map(key=>({id:key,label:rigs[id]?.actionLabels?.[key]||(id==='lionel-messi'&&key==='kick'?'Seated leg extension':labels[key])})),available:actions.every(k=>library?.clips?.[k]?.frames?.length>1)};}
export async function loadMotionLibrary(){if(!loading)loading=Promise.all([fetch('/motion/rigs-anatomy-v4/index.json').then(r=>{if(!r.ok)throw Error('Skeletal bindings unavailable');return r.json();}),fetch('/motion/library.json').then(r=>r.ok?r.json():null).catch(()=>null)]).then(([r,l])=>{rigs=r.items||r;library=l;return{rigs,library,available:!!l};}).catch(error=>{loading=null;throw error;});return loading;}
function rigState(profile){
 const rig=profile.rig;if(!rig)throw Error(`No skeleton for ${profile.playerId}`);
 const rest=rig.positions.map(p=>new THREE.Vector3().fromArray(p));
 const bones=rest.map((p,i)=>{const b=new THREE.Bone();b.name=rig.names[i];b.position.copy(p);if(rig.parents[i]>=0)b.position.sub(rest[rig.parents[i]]);return b;});
 bones.forEach((b,i)=>{if(rig.parents[i]>=0)bones[rig.parents[i]].add(b);});
 const boneRoot=new THREE.Group();boneRoot.add(bones[0]);boneRoot.updateMatrixWorld(true);
 const skeleton=new THREE.Skeleton(bones);skeleton.calculateInverses();
 const matrices=new Float32Array(N*16),real=new Float32Array(N*4),dual=new Float32Array(N*4);
 const identity=new THREE.Quaternion(),work=new THREE.Quaternion(),rotation=new THREE.Quaternion(),matrix=new THREE.Matrix4();
 const hinges={7:[6,7,8],11:[10,11,12],14:[13,14,15],17:[16,17,18]};
 function bodyFrame(points){
  const y=points[6].clone().add(points[10]).multiplyScalar(.5).sub(points[0]).normalize();
  const x=points[6].clone().sub(points[10]);x.addScaledVector(y,-x.dot(y)).normalize();
  const z=new THREE.Vector3().crossVectors(x,y).normalize();x.crossVectors(y,z).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,z));
 }
 const targetBody=bodyFrame(rest),hingeInfo={};
 for(const [j,[a,b,c]]of Object.entries(hinges)){
  const upper=rest[b].clone().sub(rest[a]).normalize(),lower=rest[c].clone().sub(rest[b]).normalize();
  let angle=Math.acos(THREE.MathUtils.clamp(upper.dot(lower),-1,1));const axis=new THREE.Vector3().crossVectors(upper,lower);
  if(axis.lengthSq()<.006){axis.set(1,0,0).applyQuaternion(targetBody);if(Number(j)===7||Number(j)===11)axis.negate();}
  axis.normalize();if(hingeDirectionOverrides[profile.playerId]?.[j]===-1){axis.negate();angle=-angle;}
  hingeInfo[j]={angle,axis,limit:Math.max(angle,THREE.MathUtils.degToRad(Number(j)===14||Number(j)===17?145:150))};
 }
 // A raised arm and a hanging arm have different local flexion axes. Map
 // each limb in its own rest frame before applying the source joint delta.
 function directedFrame(direction,lateral,fallback){
  const y=direction.clone();if(y.lengthSq()<1e-10)return fallback.clone();y.normalize();
  const x=lateral.clone().addScaledVector(y,-lateral.dot(y));
  if(x.lengthSq()<1e-8){x.set(0,0,1).applyQuaternion(fallback);x.addScaledVector(y,-x.dot(y));}
  if(x.lengthSq()<1e-8){x.set(0,1,0);x.addScaledVector(y,-x.dot(y));}
  x.normalize();const z=new THREE.Vector3().crossVectors(x,y).normalize();x.crossVectors(y,z).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,z));
 }
 function limbFrames(points,tips,body,axes){
  const result=Array.from({length:N},()=>body.clone()),lateral=new THREE.Vector3(1,0,0).applyQuaternion(body);
  for(const [joint,child,hinge]of [[6,7,7],[10,11,11],[13,14,14],[16,17,17]])result[joint]=directedFrame(points[child].clone().sub(points[joint]),axes[hinge],body);
  for(const j of [3,4,8,12,15,18]){
   const x=j===8?axes[7]:j===12?axes[11]:j===15?axes[14]:j===18?axes[17]:lateral;
   result[j]=directedFrame(tips[j].clone().sub(points[j]),x,body);
  }
  return result;
 }
 const targetFrames=limbFrames(rest,rig.tips.map(p=>new THREE.Vector3().fromArray(p)),targetBody,Object.fromEntries(Object.entries(hingeInfo).map(([j,v])=>[j,v.axis])));
 // C1 saturation preserves small movement and approaches the established cap
 // smoothly instead of abruptly flattening a joint at a hard threshold.
 function softPositive(value,limit){
  if(limit<=1e-10)return 0;const start=limit*.75;
  return value<=start?value:start+(limit-start)*Math.tanh((value-start)/(limit-start));
 }
 function softSigned(value,lo,hi){return value<0?-softPositive(-value,-lo):softPositive(value,hi);}
 function sourceData(clip){
  if(sharedClipCache.has(clip))return sharedClipCache.get(clip);
  const sk=library.skeleton,indices=SOMA.map(n=>(sk.jointNames||sk.names).indexOf(n)),parents=sk.parents;
  const sourceFrames=clip.frames.map(frame=>{
   const world=[],pos=[];
   frame.rotations.forEach((q,i)=>{const rotation=new THREE.Quaternion().fromArray(q),p=parents[i];world.push(p>=0?world[p].clone().multiply(rotation):rotation);pos.push(p>=0?new THREE.Vector3().fromArray(sk.restPositions[i]).applyQuaternion(world[p]).add(pos[p]):new THREE.Vector3().fromArray(frame.root));});
   return{world,pos};
  });
  const neutral=sourceFrames[0],sourceBody=bodyFrame(indices.map(i=>neutral.pos[i]));
  const relativeRest=indices.map((k,j)=>{const parent=rig.parents[j];return parent>=0?neutral.world[indices[parent]].clone().invert().multiply(neutral.world[k]):neutral.world[k].clone();});
  const frames=sourceFrames.map(({world,pos})=>{
   const delta=indices.map((k,j)=>{const parent=rig.parents[j],q=parent>=0?world[indices[parent]].clone().invert().multiply(world[k]):world[k].clone();q.multiply(relativeRest[j].clone().invert());if(parent>=0){const basis=neutral.world[indices[parent]];q.premultiply(basis).multiply(basis.clone().invert());}return q.normalize();});
   const flex={};for(const [j,[a,b,c]]of Object.entries(hinges)){const u=pos[indices[b]].clone().sub(pos[indices[a]]).normalize(),v=pos[indices[c]].clone().sub(pos[indices[b]]).normalize();flex[j]=Math.acos(THREE.MathUtils.clamp(u.dot(v),-1,1));}
   return{delta,flex};
  });
  // A fixed symmetric five-sample filter is evaluated once per clip. It is
  // independent of render cadence, does not accumulate latency, and retains
  // the first-frame rest identity. Original MotionBricks samples stay intact.
  if(refinement.timeFiltering){
   const kernel=[1,4,6,4,1],raw=frames.map((frame,i)=>({...frame,root:clip.frames[i].root.slice()}));
   for(let i=0;i<frames.length;i++){
    const neighbours=kernel.map((weight,k)=>({weight,frame:raw[THREE.MathUtils.clamp(i+k-2,0,raw.length-1)]}));
    const delta=Array.from({length:N},(_,joint)=>{
     const reference=raw[i].delta[joint],sum=new THREE.Vector4();
     for(const{weight,frame}of neighbours){const q=frame.delta[joint],sign=q.dot(reference)<0?-1:1;sum.x+=q.x*weight*sign;sum.y+=q.y*weight*sign;sum.z+=q.z*weight*sign;sum.w+=q.w*weight*sign;}
     return new THREE.Quaternion(sum.x,sum.y,sum.z,sum.w).normalize();
    });
    const flex={};for(const joint of Object.keys(hinges))flex[joint]=neighbours.reduce((sum,n)=>sum+n.weight*n.frame.flex[joint],0)/16;
    const root=[0,1,2].map(axis=>neighbours.reduce((sum,n)=>sum+n.weight*n.frame.root[axis],0)/16);
    frames[i]={delta,flex,root};
   }
   const restInverse=frames[0].delta.map(q=>q.clone().invert()),flexBias={},rootBias=frames[0].root.map((v,k)=>v-clip.frames[0].root[k]);
   for(const joint of Object.keys(hinges))flexBias[joint]=frames[0].flex[joint]-raw[0].flex[joint];
   for(const frame of frames){frame.delta.forEach((q,j)=>q.multiply(restInverse[j]).normalize());for(const joint of Object.keys(hinges))frame.flex[joint]-=flexBias[joint];frame.root=frame.root.map((v,k)=>v-rootBias[k]);}
  }else frames.forEach((frame,i)=>frame.root=clip.frames[i].root.slice());
  const sourcePoints=indices.map(i=>neutral.pos[i]),sourceTips=sourcePoints.map(p=>p.clone()),names=sk.jointNames||sk.names;
  for(const [j,name]of [[3,'Head'],[4,'HeadEnd'],[8,'LeftHandMiddle1'],[12,'RightHandMiddle1'],[15,'LeftToeBase'],[18,'RightToeBase']]){
   const index=names.indexOf(name);if(index>=0)sourceTips[j]=neutral.pos[index];
  }
  const sourceAxes={};for(const [j,[a,b,c]]of Object.entries(hinges)){
   const u=sourcePoints[b].clone().sub(sourcePoints[a]).normalize(),v=sourcePoints[c].clone().sub(sourcePoints[b]).normalize(),axis=new THREE.Vector3().crossVectors(u,v);
   if(axis.lengthSq()<.006){axis.set(1,0,0).applyQuaternion(sourceBody);if(Number(j)===7||Number(j)===11)axis.negate();}sourceAxes[j]=axis.normalize();
  }
  const sourceFramesByJoint=limbFrames(sourcePoints,sourceTips,sourceBody,sourceAxes);
  const peakAngles=Array.from({length:N},(_,j)=>Math.max(...frames.map(frame=>2*Math.acos(THREE.MathUtils.clamp(Math.abs(frame.delta[j].w),-1,1)))));
  const data={frames,sourceBody,sourceFramesByJoint,peakAngles};sharedClipCache.set(clip,data);return data;
 }
 function refresh(){
  boneRoot.updateMatrixWorld(true);skeleton.update();matrices.set(skeleton.boneMatrices);
  for(let i=0;i<N;i++){
   matrix.fromArray(matrices,i*16);rotation.setFromRotationMatrix(matrix).normalize();rotation.toArray(real,i*4);
   const tx=matrices[i*16+12],ty=matrices[i*16+13],tz=matrices[i*16+14],{x,y,z,w}=rotation,o=i*4;
   dual[o]=.5*(tx*w+ty*z-tz*y);dual[o+1]=.5*(-tx*z+ty*w+tz*x);dual[o+2]=.5*(tx*y-ty*x+tz*w);dual[o+3]=-.5*(tx*x+ty*y+tz*z);
  }
 }
 function reset(){bones.forEach((b,i)=>{b.quaternion.identity();b.position.copy(rest[i]);if(rig.parents[i]>=0)b.position.sub(rest[rig.parents[i]]);b.scale.setScalar(1);});refresh();}
 // Some source sculptures have a hand physically joined to shorts or a shirt.
 // Keep that contact, solving the two fixed-length arm segments rather than
 // stretching the shared surface when the torso or contacted leg moves.
 const contacts=rig.contacts||[],contactErrors=[];
 function solveContacts(){
  contactErrors.length=0;
  for(const contact of contacts){
   boneRoot.updateMatrixWorld(true);
   const {upperArm,foreArm,hand,targetBone}=contact,parent=rig.parents[upperArm];
   const targetTransform=bones[targetBone].matrixWorld.clone().multiply(skeleton.boneInverses[targetBone]);
   const target=rest[hand].clone().applyMatrix4(targetTransform);let shoulder=new THREE.Vector3().setFromMatrixPosition(bones[upperArm].matrixWorld);
   const upper=rest[foreArm].clone().sub(rest[upperArm]),lower=rest[hand].clone().sub(rest[foreArm]),lengthA=upper.length(),lengthB=lower.length();
   if((parent===5||parent===9)&&target.distanceTo(shoulder)>lengthA+lengthB-1e-5){
    // A small scapular swivel can preserve a source hand contact at full reach.
    // The clavicle length remains fixed; no shoulder or arm is stretched.
    const pivot=new THREE.Vector3().setFromMatrixPosition(bones[parent].matrixWorld),offset=shoulder.clone().sub(pivot),towards=target.clone().sub(pivot).normalize();
    const turn=new THREE.Quaternion().setFromUnitVectors(offset.clone().normalize(),towards),angle=2*Math.acos(Math.abs(THREE.MathUtils.clamp(turn.w,-1,1))),maximum=Math.min(1,THREE.MathUtils.degToRad(35)/Math.max(angle,1e-8));
    let lo=0,hi=maximum;const testTurn=new THREE.Quaternion();
    for(let i=0;i<20;i++){const mid=(lo+hi)/2;testTurn.identity().slerp(turn,mid);const trial=offset.clone().applyQuaternion(testTurn).add(pivot);if(trial.distanceTo(target)>lengthA+lengthB-1e-5)lo=mid;else hi=mid;}
    const world=new THREE.Quaternion(),grandWorld=new THREE.Quaternion();bones[parent].getWorldQuaternion(world);bones[rig.parents[parent]].getWorldQuaternion(grandWorld);
    bones[parent].quaternion.copy(grandWorld.invert().multiply(testTurn.identity().slerp(turn,hi).multiply(world)));
    boneRoot.updateMatrixWorld(true);shoulder.setFromMatrixPosition(bones[upperArm].matrixWorld);
   }
   const direction=target.clone().sub(shoulder),distance=direction.length();direction.normalize();
   const reach=THREE.MathUtils.clamp(distance,Math.abs(lengthA-lengthB)+1e-6,lengthA+lengthB-1e-6);
   const parentTransform=bones[parent].matrixWorld.clone().multiply(skeleton.boneInverses[parent]);
   const pole=rest[foreArm].clone().applyMatrix4(parentTransform).sub(shoulder);pole.addScaledVector(direction,-pole.dot(direction));
   if(pole.lengthSq()<1e-10)pole.set(0,0,1).applyQuaternion(targetBody).addScaledVector(direction,-pole.dot(direction));
   pole.normalize();const along=(lengthA*lengthA-lengthB*lengthB+reach*reach)/(2*reach),height=Math.sqrt(Math.max(0,lengthA*lengthA-along*along));
   const elbow=shoulder.clone().addScaledVector(direction,along).addScaledVector(pole,height),wrist=shoulder.clone().addScaledVector(direction,reach);
   let upperWorld=new THREE.Quaternion().setFromUnitVectors(upper.clone().normalize(),elbow.clone().sub(shoulder).normalize());
   let lowerWorld=new THREE.Quaternion().setFromUnitVectors(lower.clone().normalize(),wrist.clone().sub(elbow).normalize());
   if(refinement.contactTwist){
    // Preserve the FK orientation around each bone when IK corrects its aim.
    // Minimal rotations from the rest axes otherwise discard all axial roll.
    bones[upperArm].getWorldQuaternion(upperWorld);bones[foreArm].getWorldQuaternion(lowerWorld);
    upperWorld.premultiply(new THREE.Quaternion().setFromUnitVectors(upper.clone().normalize().applyQuaternion(upperWorld),elbow.clone().sub(shoulder).normalize()));
    lowerWorld.premultiply(new THREE.Quaternion().setFromUnitVectors(lower.clone().normalize().applyQuaternion(lowerWorld),wrist.clone().sub(elbow).normalize()));
    const contactOrientation=new THREE.Quaternion();bones[targetBone].getWorldQuaternion(contactOrientation);
    const relative=lowerWorld.clone().invert().multiply(contactOrientation),axis=lower.clone().normalize(),projection=relative.x*axis.x+relative.y*axis.y+relative.z*axis.z;
    const twist=new THREE.Quaternion(axis.x*projection,axis.y*projection,axis.z*projection,relative.w);
    if(twist.lengthSq()>1e-10){twist.normalize();if(twist.w<0)twist.set(-twist.x,-twist.y,-twist.z,-twist.w);lowerWorld.multiply(new THREE.Quaternion().slerp(twist,.65));}
   }
   const parentWorld=new THREE.Quaternion();bones[parent].getWorldQuaternion(parentWorld);
   bones[upperArm].quaternion.copy(parentWorld.invert().multiply(upperWorld));
   bones[foreArm].quaternion.copy(upperWorld.clone().invert().multiply(lowerWorld));
   const contactWorld=new THREE.Quaternion();bones[targetBone].getWorldQuaternion(contactWorld);
   bones[hand].quaternion.copy(lowerWorld.clone().invert().multiply(contactWorld));
   contactErrors.push({hand,targetBone,distance:Math.abs(distance-reach)});
  }
 }
 // Limits are rotations, never bone or vertex scaling. Elbows/knees are hinges.
 const limits=[12,6,8,10,12,8,35,0,4,8,35,0,4,32,0,5,32,0,5];
 function update(t,actionIndex=0,weight=1){
  const action=typeof actionIndex==='string'?actionIndex:profile.actions[actionIndex%profile.actions.length]?.id,clip=library?.clips?.[action];
  if(!clip?.frames?.length||!weight){reset();return false;}
  const data=sourceData(clip),fps=clip.fps||library.fps||30,duration=(clip.frames.length-1)/fps,seconds=((t%duration)+duration)%duration,index=Math.min(clip.frames.length-2,Math.floor(seconds*fps)),alpha=seconds*fps-index;
  const seam=THREE.MathUtils.smoothstep(seconds/duration,.84,1),gain=THREE.MathUtils.clamp(weight,0,1)*(1-seam),mapping=targetBody.clone().multiply(data.sourceBody.clone().invert()),unmap=mapping.clone().invert();
  const frameSelection=refinement.playerFrames?.[profile.playerId]??refinement.frameBones??rig.retargetFrames;
  const selectedFrames=Array.isArray(frameSelection)?frameSelection:frameSelection?.[action]??frameSelection?.default??[];
  const limitConfig=refinement.playerLimits?.[profile.playerId]??rig.motionLimits??{},jointLimits={...limitConfig,...limitConfig.default,...limitConfig[action]};
  for(let j=0;j<N;j++){
   const useFrame=refinement.frames===true||(refinement.frames!==false&&selectedFrames.includes(j));
   const jointMapping=useFrame?targetFrames[j].clone().multiply(data.sourceFramesByJoint[j].clone().invert()):mapping;
   const jointUnmap=useFrame?jointMapping.clone().invert():unmap;
   const override=typeof jointLimits[j]==='number'&&Number.isFinite(jointLimits[j])?Math.max(0,THREE.MathUtils.degToRad(jointLimits[j])):null;
   const hinge=hingeInfo[j];
   if(hinge){
    const sourceAngle=THREE.MathUtils.lerp(data.frames[index].flex[j],data.frames[index+1].flex[j],alpha),delta=(sourceAngle-data.frames[0].flex[j])*.68;
    const lower=Math.max(Math.min(0,hinge.angle)-hinge.angle,-.65,override===null?-Infinity:-override),upper=Math.min(hinge.limit-hinge.angle,.7,override===null?Infinity:override);
    const bounded=refinement.softLimits?softSigned(delta,lower,upper):THREE.MathUtils.clamp(delta,lower,upper);
    bones[j].quaternion.setFromAxisAngle(hinge.axis,bounded*gain);
   }else{
    work.copy(data.frames[index].delta[j]).slerp(data.frames[index+1].delta[j],alpha).premultiply(jointMapping).multiply(jointUnmap).normalize();
    if(work.w<0)work.set(-work.x,-work.y,-work.z,-work.w);
    const angle=2*Math.acos(THREE.MathUtils.clamp(work.w,-1,1)),limit=override??THREE.MathUtils.degToRad(limits[j]);
    // Small terminal ranges should follow the source curve, not spend most
    // of a clip saturated at +limit/-limit and snap through zero on reversal.
    // Normalize only wrists/ankles to the same existing peak range; hips,
    // knees, shoulders, torso and head keep their established action range.
    const scale=refinement.terminalRange&&[8,12,15,18].includes(j)?Math.min(.7,limit/Math.max(data.peakAngles[j],1e-8)):.7;
    const bounded=refinement.softLimits?softPositive(angle*scale,limit):Math.min(angle*scale,limit);
    bones[j].quaternion.copy(identity).slerp(work,gain*bounded/Math.max(angle,1e-8));
   }
  }
  // A documented source contact may join two adjacent limb surfaces. Preserve
  // that joint relationship while the remaining joints continue to articulate.
  for(const joint of rig.lockedJoints||[])bones[joint].quaternion.identity();
  const a=data.frames[index].root,b=data.frames[index+1].root,base=data.frames[0].root;
  bones[0].position.copy(rest[0]);bones[0].position.y+=THREE.MathUtils.clamp((THREE.MathUtils.lerp(a[1],b[1],alpha)-base[1])*1.45,-.45,.65)*gain;
  solveContacts();refresh();return true;
 }
 reset();return{rig,bones,boneRoot,skeleton,matrices,real,dual,contactErrors,update,reset,dispose(){skeleton.dispose();}};
}
async function getWeights(spec,position,rig){if(!spec||spec.count!==position.count)throw Error('The anatomical skin weights do not match this sculpture. Please refresh the complete project.');if(!weightCache.has(spec.url))weightCache.set(spec.url,fetch(spec.url).then(r=>{if(!r.ok)throw Error('Skin weights unavailable');return r.arrayBuffer();}));const bytes=await weightCache.get(spec.url);return{indices:new Uint8Array(bytes,0,spec.count*4),weights:new Float32Array(bytes,spec.indexBytes,spec.count*4)};}
function patchMaterial(material,uniforms){
 const previous=material.onBeforeCompile,cache=material.customProgramCacheKey;
 material.onBeforeCompile=function(shader,renderer){
  previous?.call(this,shader,renderer);Object.assign(shader.uniforms,uniforms);
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
attribute vec4 archiveSkinIndex;
attribute vec4 archiveSkinWeight;
uniform vec4 archiveReal[19];
uniform vec4 archiveDual[19];
void archiveBlendDQ(out vec4 realQ,out vec4 dualQ){
 vec4 referenceQ=archiveReal[int(archiveSkinIndex.x)];realQ=vec4(0.0);dualQ=vec4(0.0);
 for(int i=0;i<4;i++){
  int j=int(archiveSkinIndex[i]);float weight=archiveSkinWeight[i]*(dot(referenceQ,archiveReal[j])<0.0?-1.0:1.0);
  realQ+=weight*archiveReal[j];dualQ+=weight*archiveDual[j];
 }
 float magnitude=max(length(realQ),0.000001);realQ/=magnitude;dualQ/=magnitude;
 dualQ-=realQ*dot(realQ,dualQ);
}
vec3 archiveRotateDQ(vec4 q,vec3 p){return p+2.0*cross(q.xyz,cross(q.xyz,p)+q.w*p);}
vec3 archiveTranslateDQ(vec4 r,vec4 d){return 2.0*(r.w*d.xyz-d.w*r.xyz+cross(r.xyz,d.xyz));}
`);
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
{vec4 r,d;archiveBlendDQ(r,d);transformed=archiveRotateDQ(r,transformed)+archiveTranslateDQ(r,d);}`);
  shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
{vec4 r,d;archiveBlendDQ(r,d);objectNormal=archiveRotateDQ(r,objectNormal);
 #ifdef USE_TANGENT
 objectTangent=archiveRotateDQ(r,objectTangent);
 #endif
}`);
 };
 material.customProgramCacheKey=function(){return(cache?.call(this)||'')+'-archive-anatomical-dq-v4';};material.needsUpdate=true;return()=>{material.onBeforeCompile=previous;material.customProgramCacheKey=cache;material.needsUpdate=true;};
}
export async function createMotionRig(root,item,{playerId=item?.playerId,kind='mesh'}={}){
 await loadMotionLibrary();const profile=getMotionProfile(playerId),state=rigState(profile),restores=[],objects=[],materials=new Set();root.traverse(o=>{if((o.isMesh||o.isPoints)&&o.geometry?.attributes.position)objects.push(o);});const uniforms={archiveReal:{value:state.real},archiveDual:{value:state.dual}};
 const football=objects.length?await import('./source-football.js').then(m=>m.createSourceFootball(objects,state,profile,{kind,library,makeState:rigState})):null;
 for(let i=0;i<objects.length;i++){const object=objects[i],geometry=object.geometry,position=geometry.attributes.position,spec=object.isPoints?state.rig.pointWeights:state.rig.meshWeights?.[i],{indices,weights}=await getWeights(spec,position,state.rig);if(object.isPoints&&object.userData.restPositions){position.array.set(object.userData.restPositions);position.needsUpdate=true;}if(football&&i===(football.info.primitive||0))await football.bindClosure(indices,weights);geometry.setAttribute('archiveSkinIndex',new THREE.Uint8BufferAttribute(indices,4));geometry.setAttribute('archiveSkinWeight',new THREE.Float32BufferAttribute(weights,4));(Array.isArray(object.material)?object.material:[object.material]).forEach(m=>{if(!materials.has(m)){materials.add(m);restores.push(patchMaterial(m,uniforms));}});object.frustumCulled=false;}
 for(const object of football?.skinAttachments||[]){for(const m of Array.isArray(object.material)?object.material:[object.material])if(!materials.has(m)){materials.add(m);restores.push(patchMaterial(m,uniforms));}}
 root.userData.motionRig=state;root.userData.skeletalBinding={jointCount:N,influences:4,playerId,method:state.rig.method,skinning:'antipodal dual quaternion',retarget:'anatomical local joints with elbow/knee hinges'};
 return{profile,football,get motionBounds(){const b=profile.rig.motionBounds||profile.rig.surfaceBounds;if(!football)return b;const box=new THREE.Box3(new THREE.Vector3(...b.min),new THREE.Vector3(...b.max));box.union(football.getBounds());return{min:box.min.toArray(),max:box.max.toArray()};},get available(){return getMotionProfile(playerId).available;},update(t,action=0,weight=1){const playing=state.update(t,action,weight);football?.update(t,action,weight);return playing;},reset(){state.reset();football?.reset();},createSkeleton:color=>createPlayerSkeleton(playerId,color),getJointPositions:()=>state.bones.map(b=>new THREE.Vector3().setFromMatrixPosition(b.matrixWorld)),dispose(){state.reset();football?.dispose();restores.forEach(f=>f());objects.forEach(o=>{o.geometry.deleteAttribute('archiveSkinIndex');o.geometry.deleteAttribute('archiveSkinWeight');});delete root.userData.motionRig;state.dispose();}};
}
export async function createPlayerSkeleton(playerId,color=0xeac76a){
 await loadMotionLibrary();const profile=getMotionProfile(playerId),state=rigState(profile),object=new THREE.Group(),inner=new THREE.Group();object.add(inner);const bounds=state.rig.surfaceBounds;inner.position.fromArray(bounds.center).multiplyScalar(-1);object.scale.setScalar(2.8/bounds.size[1]);
 const edges=state.rig.parents.map((p,i)=>[p,i]).filter(([p])=>p>=0),positions=new Float32Array(edges.length*6),geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));const material=new THREE.LineBasicMaterial({color,transparent:true,opacity:.95});inner.add(new THREE.LineSegments(geometry,material));
 const jointGeo=new THREE.IcosahedronGeometry(.037,1),jointMat=new THREE.MeshBasicMaterial({color}),joints=new THREE.InstancedMesh(jointGeo,jointMat,N);joints.frustumCulled=false;inner.add(joints);const matrix=new THREE.Matrix4(),point=new THREE.Vector3();
 function draw(){state.bones.forEach((b,i)=>{point.setFromMatrixPosition(b.matrixWorld);matrix.makeTranslation(point.x,point.y,point.z);joints.setMatrixAt(i,matrix);});edges.forEach(([p,c],i)=>{point.setFromMatrixPosition(state.bones[p].matrixWorld).toArray(positions,i*6);point.setFromMatrixPosition(state.bones[c].matrixWorld).toArray(positions,i*6+3);});joints.instanceMatrix.needsUpdate=true;geometry.attributes.position.needsUpdate=true;geometry.computeBoundingSphere();}
 draw();return{object,profile,get available(){return getMotionProfile(playerId).available;},update(t,action=0,weight=1){state.update(t,action,weight);draw();},reset(){state.reset();draw();},getJointPositions:()=>state.bones.map(b=>new THREE.Vector3().setFromMatrixPosition(b.matrixWorld).sub(new THREE.Vector3().fromArray(bounds.center)).multiplyScalar(2.8/bounds.size[1])),dispose(){state.dispose();geometry.dispose();material.dispose();jointGeo.dispose();jointMat.dispose();}};
}

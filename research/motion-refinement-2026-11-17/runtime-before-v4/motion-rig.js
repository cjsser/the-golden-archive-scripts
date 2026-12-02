import * as THREE from 'three';
// Anatomical local-joint retargeting and antipodal-safe dual-quaternion skinning.
const N=19,SOMA=['Hips','Spine2','Chest','Neck1','Head','LeftShoulder','LeftArm','LeftForeArm','LeftHand','RightShoulder','RightArm','RightForeArm','RightHand','LeftLeg','LeftShin','LeftFoot','RightLeg','RightShin','RightFoot'];
let rigs={},library=null,loading=null;const weightCache=new Map(),sharedClipCache=new Map();
const defenders=new Set(['fabio-cannavaro','franz-beckenbauer','matthias-sammer']);
const midfielders=new Set(['kaka','luis-suarez','johan-cruyff','pavel-nedved','ronaldinho','josef-masopust','gianni-rivera','michel-platini','lothar-matthaus','zinedine-zidane','luka-modric','rodri','luis-figo','ruud-gullit']);
const labels={kick:'Strike the ball',pass:'Short pass',jump:'Vertical leap',header:'Aerial header',crouch:'Low recovery',celebrate:'Celebration',save:'High save',run:'Running rhythm'};
// Source-pose review: the nearly straight planted knee must flex backwards.
// A small backwards error in a fitted rest pivot is not a valid flexion axis.
const hingeDirectionOverrides={'luka-modric':{14:-1},'michael-owen':{14:-1},'zinedine-zidane':{17:-1}};
export function getMotionProfile(id){let actions=id==='lev-yashin'?['save','jump','crouch']:defenders.has(id)?['header','pass','crouch']:midfielders.has(id)?['pass','run','jump']:['kick','header','celebrate'];if(['alfredo-di-stefano','bobby-charlton','jean-pierre-papin','fabio-cannavaro','marco-van-basten'].includes(id))actions=['kick','header','jump'];if(id==='lionel-messi')actions=['kick','celebrate','crouch'];if(id==='cristiano-ronaldo')actions=['celebrate','header','crouch'];if(['gerd-muller','zinedine-zidane'].includes(id))actions=['kick','pass','header'];if(id==='ronaldo')actions=['kick','run','pass'];return{playerId:id,rig:rigs[id]||null,actions:actions.map(key=>({id:key,label:rigs[id]?.actionLabels?.[key]||(id==='lionel-messi'&&key==='kick'?'Seated leg extension':labels[key])})),available:actions.every(k=>library?.clips?.[k]?.frames?.length>1)};}
export async function loadMotionLibrary(){if(!loading)loading=Promise.all([fetch('/motion/rigs-anatomy-v3/index.json').then(r=>{if(!r.ok)throw Error('Skeletal bindings unavailable');return r.json();}),fetch('/motion/library.json').then(r=>r.ok?r.json():null).catch(()=>null)]).then(([r,l])=>{rigs=r.items||r;library=l;return{rigs,library,available:!!l};}).catch(error=>{loading=null;throw error;});return loading;}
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
  const data={frames,sourceBody};sharedClipCache.set(clip,data);return data;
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
   const upperWorld=new THREE.Quaternion().setFromUnitVectors(upper.normalize(),elbow.clone().sub(shoulder).normalize());
   const lowerWorld=new THREE.Quaternion().setFromUnitVectors(lower.normalize(),wrist.clone().sub(elbow).normalize());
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
  for(let j=0;j<N;j++){
   const hinge=hingeInfo[j];
   if(hinge){
    const sourceAngle=THREE.MathUtils.lerp(data.frames[index].flex[j],data.frames[index+1].flex[j],alpha),delta=(sourceAngle-data.frames[0].flex[j])*.68;
    const bounded=THREE.MathUtils.clamp(delta,Math.max(Math.min(0,hinge.angle)-hinge.angle,-.65),Math.min(hinge.limit-hinge.angle,.7));
    bones[j].quaternion.setFromAxisAngle(hinge.axis,bounded*gain);
   }else{
    work.copy(data.frames[index].delta[j]).slerp(data.frames[index+1].delta[j],alpha).premultiply(mapping).multiply(unmap).normalize();
    if(work.w<0)work.set(-work.x,-work.y,-work.z,-work.w);
    const angle=2*Math.acos(THREE.MathUtils.clamp(work.w,-1,1)),limit=THREE.MathUtils.degToRad(limits[j]);
    bones[j].quaternion.copy(identity).slerp(work,gain*Math.min(.7,limit/Math.max(angle,1e-8)));
   }
  }
  // A documented source contact may join two adjacent limb surfaces. Preserve
  // that joint relationship while the remaining joints continue to articulate.
  for(const joint of rig.lockedJoints||[])bones[joint].quaternion.identity();
  const a=clip.frames[index].root,b=clip.frames[index+1].root,base=clip.frames[0].root;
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
 material.customProgramCacheKey=function(){return(cache?.call(this)||'')+'-archive-anatomical-dq-v3';};material.needsUpdate=true;return()=>{material.onBeforeCompile=previous;material.customProgramCacheKey=cache;material.needsUpdate=true;};
}
export async function createMotionRig(root,item,{playerId=item?.playerId,kind='mesh'}={}){
 await loadMotionLibrary();const profile=getMotionProfile(playerId),state=rigState(profile),restores=[],objects=[],materials=new Set();root.traverse(o=>{if((o.isMesh||o.isPoints)&&o.geometry?.attributes.position)objects.push(o);});const uniforms={archiveReal:{value:state.real},archiveDual:{value:state.dual}};
 for(let i=0;i<objects.length;i++){const object=objects[i],geometry=object.geometry,position=geometry.attributes.position,spec=object.isPoints?state.rig.pointWeights:state.rig.meshWeights?.[i],{indices,weights}=await getWeights(spec,position,state.rig);if(object.isPoints&&object.userData.restPositions){position.array.set(object.userData.restPositions);position.needsUpdate=true;}geometry.setAttribute('archiveSkinIndex',new THREE.Uint8BufferAttribute(indices,4));geometry.setAttribute('archiveSkinWeight',new THREE.Float32BufferAttribute(weights,4));(Array.isArray(object.material)?object.material:[object.material]).forEach(m=>{if(!materials.has(m)){materials.add(m);restores.push(patchMaterial(m,uniforms));}});object.frustumCulled=false;}
 root.userData.motionRig=state;root.userData.skeletalBinding={jointCount:N,influences:4,playerId,method:state.rig.method,skinning:'antipodal dual quaternion',retarget:'anatomical local joints with elbow/knee hinges'};
 return{profile,get available(){return getMotionProfile(playerId).available;},update:state.update,reset:state.reset,createSkeleton:color=>createPlayerSkeleton(playerId,color),getJointPositions:()=>state.bones.map(b=>new THREE.Vector3().setFromMatrixPosition(b.matrixWorld)),dispose(){state.reset();restores.forEach(f=>f());objects.forEach(o=>{o.geometry.deleteAttribute('archiveSkinIndex');o.geometry.deleteAttribute('archiveSkinWeight');});delete root.userData.motionRig;state.dispose();}};
}
export async function createPlayerSkeleton(playerId,color=0xeac76a){
 await loadMotionLibrary();const profile=getMotionProfile(playerId),state=rigState(profile),object=new THREE.Group(),inner=new THREE.Group();object.add(inner);const bounds=state.rig.surfaceBounds;inner.position.fromArray(bounds.center).multiplyScalar(-1);object.scale.setScalar(2.8/bounds.size[1]);
 const edges=state.rig.parents.map((p,i)=>[p,i]).filter(([p])=>p>=0),positions=new Float32Array(edges.length*6),geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));const material=new THREE.LineBasicMaterial({color,transparent:true,opacity:.95});inner.add(new THREE.LineSegments(geometry,material));
 const jointGeo=new THREE.IcosahedronGeometry(.037,1),jointMat=new THREE.MeshBasicMaterial({color}),joints=new THREE.InstancedMesh(jointGeo,jointMat,N);joints.frustumCulled=false;inner.add(joints);const matrix=new THREE.Matrix4(),point=new THREE.Vector3();
 function draw(){state.bones.forEach((b,i)=>{point.setFromMatrixPosition(b.matrixWorld);matrix.makeTranslation(point.x,point.y,point.z);joints.setMatrixAt(i,matrix);});edges.forEach(([p,c],i)=>{point.setFromMatrixPosition(state.bones[p].matrixWorld).toArray(positions,i*6);point.setFromMatrixPosition(state.bones[c].matrixWorld).toArray(positions,i*6+3);});joints.instanceMatrix.needsUpdate=true;geometry.attributes.position.needsUpdate=true;geometry.computeBoundingSphere();}
 draw();return{object,profile,get available(){return getMotionProfile(playerId).available;},update(t,action=0,weight=1){state.update(t,action,weight);draw();},reset(){state.reset();draw();},getJointPositions:()=>state.bones.map(b=>new THREE.Vector3().setFromMatrixPosition(b.matrixWorld).sub(new THREE.Vector3().fromArray(bounds.center)).multiplyScalar(2.8/bounds.size[1])),dispose(){state.dispose();geometry.dispose();material.dispose();jointGeo.dispose();jointMat.dispose();}};
}

import * as THREE from 'three';
import {createRoundStudyFootball,loadBootContacts,skinBoot,bootFrontPoint,keepFootballAhead} from './study-football.js';
import {loadMotionLibrary,getMotionProfile} from './motion-rig.js';
import {sampleFootballFlight,sampleFootballRotation} from './source-football.js';

const N=52,rigCache=new Map(),weightCache=new Map(),sourceCache=new Map();
const map={Spine:'Spine1',Spine1:'Spine2',Spine2:'Chest',Neck:'Neck1',LeftUpLeg:'LeftLeg',LeftLeg:'LeftShin',RightUpLeg:'RightLeg',RightLeg:'RightShin'};
let ballIndex,releaseIndexPromise;
const q=values=>new THREE.Quaternion().fromArray(values);
const v=values=>new THREE.Vector3().fromArray(values);
export async function loadNeutralRig(playerId,{museum=false}={}){
 const cacheId=playerId+(museum?':museum':'');
 if(!rigCache.has(cacheId))rigCache.set(cacheId,(async()=>{
  if(museum){const response=await fetch(`/motion/museum-v3/${playerId}/rig.json`);if(response.ok){const spec=await response.json();if(spec.playerId===playerId&&spec.approved&&spec.museumLOD)return spec;}return loadNeutralRig(playerId);}
  if(!releaseIndexPromise)releaseIndexPromise=fetch('/motion/neutral-v2/index.json',{cache:'no-cache'}).then(async r=>{
   if(r.status===404)return {items:{}};
   if(!r.ok)throw Error('The standing-pose model index could not load.');
   const data=await r.json();if(data.version!=='neutral-v2'||!data.items)throw Error('The standing-pose model index is invalid.');return data;
  }).catch(error=>{releaseIndexPromise=null;throw error;});
  const entry=(await releaseIndexPromise).items[playerId],version=entry?.approved===true?'neutral-v2':'neutral-v1';
  const response=await fetch(`/motion/${version}/${playerId}/rig.json`);
  if(!response.ok)throw Error('The standing-pose model is unavailable. Refresh the complete exhibition.');
  const spec=await response.json();
  if(spec.playerId!==playerId||(version==='neutral-v2'&&spec.approved!==true))throw Error('The standing-pose model does not match its reviewed release.');
  return spec;
 })().catch(error=>{rigCache.delete(cacheId);throw error;}));
 return rigCache.get(cacheId);
}
function sourceFrames(library,names,key){
 const cacheKey=key+'|'+names.join(',');if(sourceCache.has(cacheKey))return sourceCache.get(cacheKey);
 const sk=library.skeleton,ids=names.map(name=>{let n=name;for(const side of ['Left','Right']){if(n.startsWith(side+'Hand'))n=side+'Hand';if(n===side+'ToeBase')n=side+'Foot';}const id=sk.jointNames.indexOf(map[n]||n);if(id<0)throw Error(`Motion joint is missing: ${n}`);return id;});
 const rest=[];sk.restQuaternions.forEach((values,i)=>{const rotation=q(values),p=sk.parents[i];rest.push(p>=0?rest[p].clone().multiply(rotation):rotation);});
 const inverse=rest.map(rotation=>rotation.clone().invert());
 const frames=library.clips[key].frames.map(frame=>{const world=[];frame.rotations.forEach((values,i)=>{const rotation=q(values),p=sk.parents[i];world.push(p>=0?world[p].clone().multiply(rotation):rotation);});return{rotations:ids.map(i=>world[i].clone().multiply(inverse[i]).normalize()),root:v(frame.root).sub(v(sk.restPositions[0]))};});
 sourceCache.set(cacheKey,frames);return frames;
}

export function createNeutralState(spec,library,profile){
 if(spec.names.length!==N||spec.parents.length!==N)throw Error('The standing-pose skeleton is incomplete.');
 const rest=spec.joints.map(v),offset=rest.map((p,i)=>spec.parents[i]<0?p.clone():p.clone().sub(rest[spec.parents[i]]));
 const rotations=rest.map(()=>new THREE.Quaternion()),positions=rest.map(p=>p.clone());
 const anatomicalOffsets=Object.entries(spec.retargetTwistDegrees||{}).map(([name,degrees])=>{
  const i=spec.names.indexOf(name),side=name.startsWith('Left')?'Left':'Right';
  const wrist=spec.names.indexOf(side+'Hand'),elbow=spec.names.indexOf(side+'ForeArm');
  return {i,rotation:new THREE.Quaternion().setFromAxisAngle(rest[wrist].clone().sub(rest[elbow]).normalize(),THREE.MathUtils.degToRad(degrees))};
 }).filter(entry=>entry.i>=0);
 const fingers=spec.relaxedHands?spec.names.map((name,i)=>{
  const match=name.match(/^(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)([123])$/);if(!match)return null;
  const [,side,finger,segment]=match,hand=spec.names.indexOf(side+'Hand');
  const first=spec.names.indexOf(side+'Hand'+finger+'1'),second=spec.names.indexOf(side+'Hand'+finger+'2');
  const axis=rest[second].clone().sub(rest[first]).cross(new THREE.Vector3(0,0,1)).normalize();
  const angles=finger==='Thumb'?[5,4,3]:[finger==='Index'?8:finger==='Pinky'?17:12,18,12];
  const degrees=angles.slice(0,Number(segment)).reduce((a,b)=>a+b,0);
  return {i,hand,axis,degrees};
 }).filter(Boolean):[];
 const fingerCurl=new THREE.Quaternion();
 const real=new Float32Array(N*4),dual=new Float32Array(N*4),matrices=new Float32Array(N*16),matrix=new THREE.Matrix4(),translation=new THREE.Vector3();
 const unit=new THREE.Vector3(1,1,1),localFrames=new Map();
 function refresh(){
  for(let i=0;i<N;i++){
   const rotation=rotations[i];translation.copy(rest[i]).applyQuaternion(rotation).negate().add(positions[i]);matrix.compose(translation,rotation,unit).toArray(matrices,i*16);rotation.toArray(real,i*4);
   const{x,y,z,w}=rotation,tx=translation.x,ty=translation.y,tz=translation.z,o=i*4;
   dual[o]=.5*(tx*w+ty*z-tz*y);dual[o+1]=.5*(-tx*z+ty*w+tz*x);dual[o+2]=.5*(tx*y-ty*x+tz*w);dual[o+3]=-.5*(tx*x+ty*y+tz*z);
  }
 }
 function update(seconds,action=0,weight=1){
  const key=typeof action==='string'?action:profile.actions[action%profile.actions.length]?.id,clip=library.clips[key];if(!clip)return false;
  if(!localFrames.has(key))localFrames.set(key,sourceFrames(library,spec.names,key));
  const frames=localFrames.get(key),fps=clip.fps||library.fps||30,duration=(frames.length-1)/fps;
  const time=weight<=0?0:((seconds%duration)+duration)%duration,index=Math.min(frames.length-2,Math.floor(time*fps)),alpha=time*fps-index;
  const a=frames[index],b=frames[index+1],ground=THREE.MathUtils.lerp(spec.groundOffsets[key][index],spec.groundOffsets[key][index+1],alpha);
  for(let i=0;i<N;i++)rotations[i].slerpQuaternions(a.rotations[i],b.rotations[i],alpha);
  for(const {i,rotation} of anatomicalOffsets)rotations[i].multiply(rotation);
  // The reference palms face forward. Calibrated wrist roll and mild local
  // finger flexion turn them into relaxed moving hands, preserving bone lengths.
  const handAmount=key==='save'?0:['header','jump','celebrate'].includes(key)?.35:1;
  for(const finger of fingers){fingerCurl.setFromAxisAngle(finger.axis,THREE.MathUtils.degToRad(finger.degrees*handAmount));rotations[finger.i].copy(rotations[finger.hand]).multiply(fingerCurl);}
  for(let i=0;i<N;i++){
   const p=spec.parents[i];if(p<0)positions[i].copy(rest[i]).addScaledVector(translation.copy(a.root).lerp(b.root,alpha),spec.rootScale);else positions[i].copy(offset[i]).applyQuaternion(rotations[p]).add(positions[p]);
  }
  // One root translation preserves the source foot clearance. Bone lengths,
  // limb thickness and joint scale never change to compensate for contact.
  for(const position of positions)position.y+=ground;refresh();return true;
 }
 // Layer 2 alone uses a distance-driven gait and smooth action transitions.
 // The cyclic running interval has matching left-stride boundary poses; the
 // original clip's long standing introduction / outro are deliberately omitted.
 let fieldPrevious=null,fieldRoot=null,idleRotations=null;
 const feet=['LeftFoot','RightFoot','LeftToeBase','RightToeBase'].map(n=>spec.names.indexOf(n));
 const soleRest=Math.min(...feet.map(i=>rest[i].y));
 const lean=new THREE.Quaternion();
 function updateField(motion,dt){
  if(!idleRotations){update(0,0,1);idleRotations=rotations.map(r=>r.clone());}
  if(!fieldPrevious){fieldPrevious=rotations.map(r=>r.clone());fieldRoot=positions[0].clone();}
  let key=motion.action==='receive'?'pass':motion.action;
  if(!library.clips[key])key='run';
  const duration=(library.clips[key].frames.length-1)/(library.clips[key].fps||30);
  const phase=((motion.stride%1)+1)%1;
  const seconds=key==='run'?(49+66*phase)/30:motion.action==='receive'?.06:Math.min(.999,motion.progress)*duration;
  update(seconds,key);
  const running=key==='run',amount=running?THREE.MathUtils.smoothstep(motion.speed,.05,1.65):1;
  lean.setFromAxisAngle(new THREE.Vector3(1,0,0),running?.085*amount:0);
  const smoothing=1-Math.exp(-Math.min(.05,dt)*12);
  for(let i=0;i<N;i++){
   if(running)rotations[i].slerp(idleRotations[i],1-amount).premultiply(lean);
   rotations[i].slerp(fieldPrevious[i],1-smoothing);fieldPrevious[i].copy(rotations[i]);
  }
  // Horizontal root travel belongs to navigation, never to both systems.
  const targetY=positions[0].y;fieldRoot.y=THREE.MathUtils.lerp(fieldRoot.y,targetY,smoothing);
  positions[0].set(rest[0].x,fieldRoot.y,rest[0].z);
  for(let i=1;i<N;i++)positions[i].copy(offset[i]).applyQuaternion(rotations[spec.parents[i]]).add(positions[spec.parents[i]]);
  const floor=soleRest-Math.min(...feet.map(i=>positions[i].y));
  const jump=key==='header'?Math.sin(Math.PI*THREE.MathUtils.clamp((motion.progress-.12)/.76,0,1))*.16:0;
  for(const position of positions)position.y+=floor+jump;
  refresh();return true;
 }
 function reset(){fieldPrevious=null;fieldRoot=null;update(0,0,1);}
 reset();return{spec,profile,rest,positions,rotations,real,dual,matrices,update,updateField,reset};
}

function patchMaterial(material,uniforms){
 const previous=material.onBeforeCompile,cache=material.customProgramCacheKey;
 material.onBeforeCompile=function(shader,renderer){
  previous?.call(this,shader,renderer);Object.assign(shader.uniforms,uniforms);
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
attribute vec4 archiveSkinIndex;
attribute vec4 archiveSkinWeight;
uniform vec4 archiveReal[52];
uniform vec4 archiveDual[52];
void archiveBlendDQ(out vec4 r,out vec4 d){
 vec4 reference=archiveReal[int(archiveSkinIndex.x)];r=vec4(0.0);d=vec4(0.0);
 for(int i=0;i<4;i++){int j=int(archiveSkinIndex[i]);float weight=archiveSkinWeight[i]*(dot(reference,archiveReal[j])<0.0?-1.0:1.0);r+=weight*archiveReal[j];d+=weight*archiveDual[j];}
 float magnitude=max(length(r),0.000001);r/=magnitude;d/=magnitude;d-=r*dot(r,d);
}
vec3 archiveRotateDQ(vec4 r,vec3 p){return p+2.0*cross(r.xyz,cross(r.xyz,p)+r.w*p);}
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
 material.customProgramCacheKey=function(){return(cache?.call(this)||'')+'-archive-neutral-dq-v1';};material.needsUpdate=true;
 return()=>{material.onBeforeCompile=previous;material.customProgramCacheKey=cache;material.needsUpdate=true;};
}
async function weightsFor(spec,count){
 if(spec.count!==count)throw Error('Standing-pose geometry and skin weights do not match.');
 if(!weightCache.has(spec.url))weightCache.set(spec.url,fetch(spec.url).then(r=>{if(!r.ok)throw Error('Standing-pose weights could not load.');return r.arrayBuffer();}));
 const buffer=await weightCache.get(spec.url);if(buffer.byteLength!==spec.indexBytes+count*16)throw Error('Standing-pose skin data is incomplete.');
 return{indices:new Uint8Array(buffer,0,count*4),weights:new Float32Array(buffer,spec.indexBytes,count*4)};
}

export function createFootballMotionPlanner(spec,library,profile,radius,rest,contacts){
 const sampler=createNeutralState(spec,library,profile),plans=new Map(),matrix=new THREE.Matrix4(),height=spec.surfaceBounds.size[1];
 const boots=contacts.boots,buffers=boots.map(b=>new Float32Array(b.positions.length)),margin=Math.max(...boots.map(b=>b.coverageRadius))*1.4+height*.003;
 const forwardAt=()=>{const f=new THREE.Vector3(0,0,1).applyQuaternion(sampler.rotations[0]);f.y=0;return f.normalize();};
 function planFor(key){
  if(plans.has(key))return plans.get(key);
  const heading=key==='header',clip=library.clips[key],duration=(clip.frames.length-1)/(clip.fps||library.fps||30),paths=heading?[[]]:boots.map(()=>[]),forwards=[],hips=[];
  const head=spec.names.indexOf('Head'),forehead=v(spec.joints[head]);forehead.y=spec.surfaceBounds.max[1]-height*.045;forehead.z+=height*.055;
  for(let i=0;i<=100;i++){
   sampler.update(duration*i/100,key);const forward=forwardAt();forwards.push(forward);hips.push(sampler.positions[0].clone());
   if(heading)paths[0].push(forehead.clone().applyMatrix4(matrix.fromArray(sampler.matrices,head*16)));
   else boots.forEach((b,k)=>paths[k].push(bootFrontPoint(skinBoot(b,sampler,buffers[k]),forward)));
  }
  const forwardSpeed=(path,i)=>path[i+1].clone().sub(path[i-1]).dot(forwards[i]);
  const inFront=(path,i)=>path[i].clone().sub(hips[i]).dot(forwards[i])>height*.04;
  const airborneMinimum=spec.surfaceBounds.min[1]+radius+height*.1;
  const hasVolley=key==='kick'&&paths.some(path=>path.some((p,i)=>i>=16&&i<=64&&p.y>airborneMinimum&&inFront(path,i)&&forwardSpeed(path,i)>height*.001));
  let which=0,hit=30,best=-Infinity;
  paths.forEach((path,k)=>{for(let i=16;i<=64;i++){
   const forward=forwardSpeed(path,i);if(!heading&&(forward<=height*.0001||!inFront(path,i)))continue;
   if(hasVolley&&path[i].y<airborneMinimum)continue;
   const score=forward*4+path[i+1].distanceTo(path[i-1]);if(score>best){best=score;which=k;hit=i;}
  }});
  if(!Number.isFinite(best))throw Error('No forward contact phase for '+spec.playerId+' / '+key);
  const direction=forwards[hit].clone(),contact=paths[which][hit].clone().addScaledVector(direction,radius+margin),ground=spec.surfaceBounds.min[1]+radius;
  contact.y=Math.max(contact.y,ground);
  sampler.update(duration*hit/100,key);boots.forEach((b,k)=>skinBoot(b,sampler,buffers[k]));keepFootballAhead(contact,buffers,radius,direction,margin);
  const sceneScale=2.8/height,airborne=heading||key==='kick',plan={calibratedContact:true,duration,impact:hit/100,flightEnd:.88,rest:rest.clone(),contact,direction,distance:(key==='pass'?2.1:3.1)/sceneScale,height:(heading?.65:airborne?.48:.12)/sceneScale,ground,margin,contactJoint:heading?'Head':spec.names[boots[which].joint],kind:heading?'header':airborne?'volley':'ground-pass'};
  if(airborne){plan.incoming=contact.clone().addScaledVector(direction,(heading?1.8:1.65)/sceneScale);plan.incoming.y=Math.max(contact.y+(heading?.25:.7)/sceneScale,ground+.8/sceneScale);plan.incomingArc=.3/sceneScale;}
  // Bake a monotonic forward envelope against both boots. Interpolated runtime
  // contacts also use the live skinning palette, including between these samples.
  plan.forwardEnvelope=[];let furthest=contact.dot(direction);
  for(let i=0;i<=120;i++){const u=plan.impact+(plan.flightEnd-plan.impact)*i/120;sampler.update(duration*u,key);boots.forEach((b,k)=>skinBoot(b,sampler,buffers[k]));const ball=sampleFootballFlight(plan,duration*u);keepFootballAhead(ball,buffers,radius,direction,margin);furthest=Math.max(furthest,ball.dot(direction));plan.forwardEnvelope.push(furthest);}
  plans.set(key,plan);return plan;
 }
 return planFor;
}

async function createNeutralFootball(source,state,spec,profile,library,kind){
 if(!ballIndex)ballIndex=fetch('/motion/balls-v4/index.json').then(r=>{if(!r.ok)throw Error('Original football index is unavailable.');return r.json();});
 const info=(await ballIndex).items[spec.playerId];if(!info?.hasSourceBall)return null;
 const radius=spec.surfaceBounds.size[1]*.064,contacts=await loadBootContacts(spec.playerId),buffers=contacts.boots.map(b=>new Float32Array(b.positions.length));
 const ball=createRoundStudyFootball(radius,{kind,pointMaterial:kind==='points'?source.material:null}),pivot=new THREE.Group(),attachment=new THREE.Group();pivot.name='Round football / forward boot contact';pivot.add(ball);
 // Match the body's coordinate frame, while keeping the football rigid and
 // entirely independent of the body skinning and its joint scales.
 attachment.position.copy(source.position);attachment.quaternion.copy(source.quaternion);attachment.scale.copy(source.scale);attachment.add(pivot);source.parent.add(attachment);
 const forward=new THREE.Vector3(0,0,1),margin=Math.max(...contacts.boots.map(b=>b.coverageRadius))*1.4+spec.surfaceBounds.size[1]*.003;
 contacts.boots.forEach((b,k)=>skinBoot(b,state,buffers[k]));
 const rest=bootFrontPoint(buffers[1],forward).addScaledVector(forward,radius+margin);rest.y=spec.surfaceBounds.min[1]+radius;keepFootballAhead(rest,buffers,radius,forward,margin);
 const planFor=createFootballMotionPlanner(spec,library,profile,radius,rest,contacts);let current=null,lastCycle=null,lastKey=null,lastProjection=-Infinity,lastT=-Infinity;
 function correct(ballPosition,direction){contacts.boots.forEach((b,k)=>skinBoot(b,state,buffers[k]));return keepFootballAhead(ballPosition,buffers,radius,direction,margin);}
 function reset(){pivot.visible=true;pivot.position.copy(rest);correct(pivot.position,forward);ball.quaternion.identity();lastCycle=null;lastKey=null;lastProjection=-Infinity;lastT=-Infinity;}reset();
 return{info,pivot,radius,contacts,get direction(){return current?.direction;},
  update(t,action){
   const key=typeof action==='string'?action:profile.actions[action%profile.actions.length]?.id;if(!['kick','pass','run','header'].includes(key)){reset();return;}
   current=planFor(key);const cycle=Math.floor(t/current.duration),u=((t%current.duration)+current.duration)%current.duration/current.duration;
   if(lastCycle!==cycle||lastKey!==key||t<lastT){lastProjection=-Infinity;}lastCycle=cycle;lastKey=key;lastT=t;
   pivot.visible=u<current.flightEnd;pivot.position.copy(sampleFootballFlight(current,t));correct(pivot.position,current.direction);
   if(u>=current.impact){const f=THREE.MathUtils.clamp((u-current.impact)/(current.flightEnd-current.impact),0,1)*120,i=Math.min(119,Math.floor(f)),projection=THREE.MathUtils.lerp(current.forwardEnvelope[i],current.forwardEnvelope[i+1],f-i);lastProjection=Math.max(lastProjection,projection,pivot.position.dot(current.direction));pivot.position.addScaledVector(current.direction,Math.max(0,lastProjection-pivot.position.dot(current.direction)));}
   ball.quaternion.copy(sampleFootballRotation(current,t,radius));
  },
  planFor,reset,getBounds(){const box=new THREE.Box3().setFromCenterAndSize(rest,new THREE.Vector3(radius*2,radius*2,radius*2));for(const a of profile.actions)if(['kick','pass','run','header'].includes(a.id)){const plan=planFor(a.id);for(let i=0;i<60;i++)box.expandByPoint(sampleFootballFlight(plan,plan.duration*i/60));}return box.expandByScalar(radius);},
  dispose(){attachment.removeFromParent();ball.traverse(o=>{o.geometry?.dispose();for(const m of(Array.isArray(o.material)?o.material:o.material?[o.material]:[]))m.dispose();});}
 };
}

export async function createNeutralMotionRig(root,spec,{kind='mesh',sourceFootball=true,sharedState=null}={}){
 const{library}=await loadMotionLibrary(),profile=getMotionProfile(spec.playerId),state=sharedState||createNeutralState(spec,library,profile),objects=[],restores=[],materials=new Set();
 root.traverse(o=>{if((o.isMesh||o.isPoints)&&o.geometry?.attributes.position)objects.push(o);});
 // The source ball is a separate asset. No old vertex/triangle mask is ever
 // applied to the newly reconstructed standing body.
 const football=sourceFootball&&objects.length?await createNeutralFootball(objects[0],state,spec,profile,library,kind):null;
 for(let i=0;i<objects.length;i++){
  const object=objects[i],geometry=object.geometry,skin=await weightsFor(object.isPoints?spec.pointWeights:spec.meshWeights[i],geometry.attributes.position.count);
  geometry.setAttribute('archiveSkinIndex',new THREE.Uint8BufferAttribute(skin.indices,4));geometry.setAttribute('archiveSkinWeight',new THREE.Float32BufferAttribute(skin.weights,4));
  for(const material of(Array.isArray(object.material)?object.material:[object.material]))if(!materials.has(material)){materials.add(material);restores.push(patchMaterial(material,{archiveReal:{value:state.real},archiveDual:{value:state.dual}}));}
  const box=new THREE.Box3(v(spec.motionBounds.min),v(spec.motionBounds.max));box.expandByScalar(.12);
  geometry.boundingBox=box;geometry.boundingSphere=box.getBoundingSphere(new THREE.Sphere());object.frustumCulled=true;
 }
 root.userData.motionRig=state;root.userData.skeletalBinding={playerId:spec.playerId,jointCount:N,influences:4,restPose:'T-pose',skinning:'antipodal dual quaternion',independentRebind:true};
 return{profile,state,football,available:true,get motionBounds(){if(!football)return spec.motionBounds;const b=new THREE.Box3(v(spec.motionBounds.min),v(spec.motionBounds.max));b.union(football.getBounds());return{min:b.min.toArray(),max:b.max.toArray()};},
  update(t,action=0,weight=1){const playing=state.update(t,action,weight);if(weight>0)football?.update(t,action);else football?.reset();return playing;},updateField(motion,dt){return state.updateField(motion,dt);},reset(){state.reset();football?.reset();},getJointPositions:()=>state.positions.map(p=>p.clone()),
  dispose(){state.reset();football?.dispose();restores.forEach(f=>f());for(const object of objects){object.geometry.deleteAttribute('archiveSkinIndex');object.geometry.deleteAttribute('archiveSkinWeight');}delete root.userData.motionRig;}
 };
}

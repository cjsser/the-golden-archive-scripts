import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
let indexPromise;const dataCache=new Map();
const BASE='/motion/balls-v4/';
async function binary(path,Type){if(!dataCache.has(path))dataCache.set(path,fetch(BASE+path).then(r=>{if(!r.ok)throw Error('Original football geometry could not load');return r.arrayBuffer();}));return new Type(await dataCache.get(path));}
const smooth=x=>{x=THREE.MathUtils.clamp(x,0,1);return x*x*(3-2*x);};
export function sampleFootballFlight(plan,seconds){
 const u=((seconds%plan.duration)+plan.duration)%plan.duration/plan.duration,p=new THREE.Vector3();
 if(plan.calibratedContact){
  if(u<=plan.impact){const f=u/plan.impact;p.copy(plan.incoming||plan.rest).lerp(plan.contact,plan.incoming?f:smooth(f));if(plan.incoming)p.y+=Math.sin(Math.PI*f)*(plan.incomingArc||0);}
  else{const f=THREE.MathUtils.clamp((u-plan.impact)/(plan.flightEnd-plan.impact),0,1),travel=1-(1-f)**3;p.copy(plan.contact).addScaledVector(plan.direction,plan.distance*travel);p.y=THREE.MathUtils.lerp(plan.contact.y,plan.ground,f)+Math.sin(Math.PI*f)*plan.height;}
  // Reset happens off-screen: never visibly pull a kicked ball backwards.
  return p;
 }
 if(plan.incoming){
  if(u<=plan.impact){const f=u/plan.impact;p.copy(plan.incoming).lerp(plan.contact,f);p.y+=Math.sin(Math.PI*f)*(plan.incomingArc||0);}
  else if(u<.78){const f=(u-plan.impact)/(.78-plan.impact);p.copy(plan.contact).addScaledVector(plan.direction,plan.distance*f);p.y=THREE.MathUtils.lerp(plan.contact.y,plan.ground,f)+Math.sin(Math.PI*f)*plan.height;}
  else{const f=smooth((u-.78)/.22),end=plan.contact.clone().addScaledVector(plan.direction,plan.distance);end.y=plan.ground;p.copy(end).lerp(plan.incoming,f);p.y+=Math.sin(Math.PI*f)*(plan.returnArc||plan.height);}
  return p;
 }
 if(u<=plan.impact){p.copy(plan.rest).lerp(plan.contact,smooth(u/plan.impact));}
 else if(u<.82){const f=(u-plan.impact)/(.82-plan.impact);p.copy(plan.contact).addScaledVector(plan.direction,plan.distance*f);p.y=THREE.MathUtils.lerp(plan.contact.y,plan.ground,f)+Math.sin(Math.PI*f)*plan.height;}
 else{const end=plan.contact.clone().addScaledVector(plan.direction,plan.distance),f=smooth((u-.82)/.18);end.y=plan.ground;p.copy(end).lerp(plan.rest,f);p.y+=Math.sin(Math.PI*f)*plan.height*.35;}
 return p;
}
export function sampleFootballRotation(plan,seconds,radius){
 if(plan.calibratedContact){const u=((seconds%plan.duration)+plan.duration)%plan.duration/plan.duration,f=THREE.MathUtils.clamp((u-plan.impact)/(plan.flightEnd-plan.impact),0,1),spin=u<=plan.impact?u/plan.impact*.6:.6+(1-(1-f)**3)*plan.distance/radius;return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(plan.direction.z,0,-plan.direction.x),spin);}
 const u=((seconds%plan.duration)+plan.duration)%plan.duration/plan.duration,back=smooth((u-.82)/.18);
 const spin=u<=plan.impact?smooth(u/plan.impact)*.6:u<.82?.6+(u-plan.impact)/(.82-plan.impact)*plan.distance/radius:.6+plan.distance/radius*(1-back);
 return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(-plan.direction.z,0,plan.direction.x),spin*(u>.82?1-back:1));
}
// Triangle partitions remove the actual source ball, never a guessed spherical
// mask. The body's vertices / UVs remain in place and keep the same skin weights.
export async function createSourceFootball(objects,state,profile,{kind,library,makeState}){
 if(!indexPromise)indexPromise=fetch(BASE+'index.json').then(r=>{if(!r.ok)throw Error('Original football index unavailable');return r.json();});
 const info=(await indexPromise).items[profile.playerId];if(!info?.hasSourceBall)return null;
 const source=objects[info.primitive||0];if(!source)return null;
 const originalGeometry=source.geometry,rest=new THREE.Vector3().fromArray(info.center),materials=(Array.isArray(source.material)?source.material:[source.material]).map(m=>{const clone=m.clone();clone.onBeforeCompile=m.onBeforeCompile;clone.customProgramCacheKey=m.customProgramCacheKey;return clone;});
 let bodyIndices,ballGeometry,ball,closure=null;const extraResources=[],ownedTextures=new Set();
 const inheritStyle=material=>{material.onBeforeCompile=materials[0].onBeforeCompile;material.customProgramCacheKey=materials[0].customProgramCacheKey;extraResources.push(material);for(const value of Object.values(material))if(value?.isTexture)ownedTextures.add(value);};
 if(kind==='points'){
  const mask=await binary(info.assets.pointMask,Uint8Array);if(mask.length!==originalGeometry.attributes.position.count)throw Error('Original football particle partition mismatch');
  const ids=[],body=[];for(let i=0;i<mask.length;i++)(mask[i]?ids:body).push(i);bodyIndices=new Uint32Array(body);ballGeometry=new THREE.BufferGeometry();
  for(const name of['position','color']){const attr=originalGeometry.attributes[name];if(!attr)continue;const values=new Float32Array(ids.length*attr.itemSize);ids.forEach((id,i)=>{for(let j=0;j<attr.itemSize;j++)values[i*attr.itemSize+j]=attr.array[id*attr.itemSize+j]-(name==='position'?info.center[j]:0);});ballGeometry.setAttribute(name,new THREE.BufferAttribute(values,attr.itemSize));}
  if(info.assets.ballPoints){const data=await fetch(BASE+info.assets.ballPoints).then(r=>r.json());ballGeometry.setAttribute('position',new THREE.Float32BufferAttribute(data.positions,3));ballGeometry.setAttribute('color',new THREE.Float32BufferAttribute(data.colors,3));}
  ball=new THREE.Points(ballGeometry,materials[0]);
  if(info.bodyClosure?.pointsURL){const data=await fetch(BASE+info.bodyClosure.pointsURL).then(r=>r.json()),geo=new THREE.BufferGeometry(),capMaterial=materials[0].clone();capMaterial.onBeforeCompile=materials[0].onBeforeCompile;capMaterial.customProgramCacheKey=materials[0].customProgramCacheKey;geo.setAttribute('position',new THREE.Float32BufferAttribute(data.positions,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(data.colors,3));closure=new THREE.Points(geo,capMaterial);extraResources.push(geo,capMaterial);}
 }else{
  bodyIndices=await binary(info.assets.bodyIndices,Uint32Array);const ballIndices=await binary(info.assets.ballIndices,Uint32Array);ballGeometry=originalGeometry.clone();ballGeometry.setIndex(new THREE.BufferAttribute(ballIndices,1));ballGeometry.translate(-rest.x,-rest.y,-rest.z);ballGeometry.clearGroups();
  ball=new THREE.Mesh(ballGeometry,materials.length===1?materials[0]:materials);
  if(info.ballClosure){const loaded=await new GLTFLoader().loadAsync(BASE+info.assets.ballGLB);ballGeometry.dispose();ballGeometry=null;ball=loaded.scene;ball.traverse(o=>{if(o.isMesh){extraResources.push(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])inheritStyle(m);}});}
  if(info.bodyClosure){const loaded=await new GLTFLoader().loadAsync(BASE+info.bodyClosure.url);closure=loaded.scene;closure.traverse(o=>{if(o.isMesh){extraResources.push(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])inheritStyle(m);}});}
 }
 const originalIndex=originalGeometry.index;originalGeometry.setIndex(new THREE.BufferAttribute(bodyIndices,1));const pivot=new THREE.Group();pivot.position.copy(rest);pivot.name='Original football / independent flight';pivot.add(ball);source.parent.add(pivot);ball.frustumCulled=false;
 const skinAttachments=[];
 if(closure){closure.traverse(o=>{if((o.isMesh||o.isPoints)&&o.geometry){o.geometry.translate(...info.bodyClosure.center);skinAttachments.push(o);o.frustumCulled=false;}});source.parent.add(closure);}
 // Use the same smoothly blended skinning as the boot at the cut boundary.
 // A rigid cap would separate from nearby vertices carrying two bone weights.
 async function bindClosure(indices,weights){
  const spec=kind==='points'?info.bodyClosure?.pointSkinWeights:info.bodyClosure?.skinWeights;
  if(spec){const raw=await binary(spec.url,Uint8Array),si=new Uint8Array(raw.buffer,0,spec.count*4),sw=new Float32Array(raw.buffer,spec.indexBytes,spec.count*4);for(const object of skinAttachments){if(object.geometry.attributes.position.count!==spec.count)throw Error('Football contact skin mismatch');object.geometry.setAttribute('archiveSkinIndex',new THREE.Uint8BufferAttribute(si,4));object.geometry.setAttribute('archiveSkinWeight',new THREE.Float32BufferAttribute(sw,4));}return;}
  const bodyVertices=[...new Set(bodyIndices)],sourcePosition=originalGeometry.attributes.position;
  for(const object of skinAttachments){const target=object.geometry.attributes.position,si=new Uint8Array(target.count*4),sw=new Float32Array(target.count*4);
   for(let i=0;i<target.count;i++){const x=target.getX(i),y=target.getY(i),z=target.getZ(i),near=[];for(const id of bodyVertices){const d=(sourcePosition.getX(id)-x)**2+(sourcePosition.getY(id)-y)**2+(sourcePosition.getZ(id)-z)**2;if(near.length<4||d<near[near.length-1][0]){near.push([d,id]);near.sort((a,b)=>a[0]-b[0]);if(near.length>4)near.pop();}}
    const sums=new Float64Array(19),exact=near[0][0]<1e-10,candidates=exact?near.slice(0,1):near;for(const [distance,id]of candidates){const influence=exact?1:1/Math.max(1e-8,distance);for(let k=0;k<4;k++)sums[indices[id*4+k]]+=weights[id*4+k]*influence;}
    const sorted=[...sums].map((w,j)=>[w,j]).sort((a,b)=>b[0]-a[0]).slice(0,4),sum=sorted.reduce((a,b)=>a+b[0],0);sorted.forEach(([w,j],k)=>{si[i*4+k]=j;sw[i*4+k]=w/sum;});
   }
   object.geometry.setAttribute('archiveSkinIndex',new THREE.Uint8BufferAttribute(si,4));object.geometry.setAttribute('archiveSkinWeight',new THREE.Float32BufferAttribute(sw,4));
  }
 }
 const plans=new Map(),sampler=makeState(profile),scale=2.8/state.rig.surfaceBounds.size[1];let currentPlan=null;
 function planFor(action){
  if(plans.has(action))return plans.get(action);const clip=library.clips[action],duration=(clip.frames.length-1)/(clip.fps||library.fps||30),restFeet=[15,18].map(j=>new THREE.Vector3().fromArray(state.rig.tips[j]));
  const foot=restFeet[0].distanceTo(rest)<=restFeet[1].distanceTo(rest)?15:18,tip=new THREE.Vector3().fromArray(state.rig.tips[foot]),path=[],matrix=new THREE.Matrix4();
  for(let i=0;i<=100;i++){sampler.update(duration*i/100,action,1);path.push(tip.clone().applyMatrix4(matrix.fromArray(sampler.matrices,foot*16)));}
  let hit=30,speed=0;for(let i=18;i<=56;i++){const s=path[i+1].distanceToSquared(path[i-1]);if(s>speed){speed=s;hit=i;}}
  const direction=path[hit+1].clone().sub(path[hit-1]);direction.y=0;
  if(direction.lengthSq()<1e-5){direction.copy(rest).sub(path[hit]);direction.y=0;}if(direction.lengthSq()<1e-5)direction.set(0,0,1);direction.normalize();
  const contact=path[hit].clone().addScaledVector(direction,info.radius*1.1);contact.y=Math.max(contact.y,info.radius+.015);
  const travel=(action==='pass'?2.1:action==='run'?2.8:3.9)/scale;
  const plan={duration,impact:hit/100,rest,contact,direction,distance:travel,height:(action==='header'?.95:.48)/scale,ground:info.radius+.015,foot};plans.set(action,plan);return plan;
 }
 function reset(){pivot.position.copy(rest);ball.quaternion.identity();}
 reset();
 return{
  info,pivot,plans,planFor,skinAttachments,bindClosure,get direction(){return currentPlan?.direction;},
  getBounds(){const box=new THREE.Box3();for(const a of profile.actions){const plan=planFor(a.id);for(let i=0;i<100;i++)box.expandByPoint(sampleFootballFlight(plan,i*plan.duration/100));}box.expandByScalar(info.radius);return box;},
  update(t,actionIndex,weight=1){if(!weight){reset();return;}const action=typeof actionIndex==='string'?actionIndex:profile.actions[actionIndex%profile.actions.length]?.id;if(!library.clips[action])return;const plan=planFor(action);currentPlan=plan;pivot.position.copy(sampleFootballFlight(plan,t));ball.quaternion.copy(sampleFootballRotation(plan,t,info.radius));},
  reset,
  dispose(){originalGeometry.setIndex(originalIndex);pivot.removeFromParent();closure?.removeFromParent();ballGeometry?.dispose();materials.forEach(m=>m.dispose());for(const r of extraResources)r.dispose();for(const texture of ownedTextures)texture.dispose();sampler.dispose();}
 };
}

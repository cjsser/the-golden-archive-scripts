import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import * as THREE from 'file:///D:/codingclassfinal/ballondor/node_modules/three/build/three.module.js';
const work='C:/Users/janch/Documents/Codex/2026-11-05/g/work/motion-rigs',pub='D:/codingclassfinal/ballondor/public';
const rigIndex=JSON.parse(await fs.readFile(work+'/rigs/index.json','utf8'));
const source=await fs.readFile(work+'/motion-rig.js','utf8');
const names=['Hips','Spine2','Chest','Neck1','Head','LeftShoulder','LeftArm','LeftForeArm','LeftHand','RightShoulder','RightArm','RightForeArm','RightHand','LeftLeg','LeftShin','LeftFoot','RightLeg','RightShin','RightFoot'];
const parents=rigIndex.items['lionel-messi'].parents;
const q=names.map(()=>[0,0,0,1]),q2=q.map(q=>q.slice());q2[6]=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),.4).toArray();q2[14]=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),.4).toArray();
const fixture={fps:1,skeleton:{jointNames:names,parents},clips:Object.fromEntries(['kick','pass','header','jump','run','save','crouch','celebrate'].map(a=>[a,{fps:1,frames:[{root:[0,0,0],rotations:q},{root:[0,.1,0],rotations:q2},{root:[0,0,0],rotations:q}]}]))};
globalThis.fetch=async url=>{if(url==='/motion/library.json')return{ok:true,json:async()=>fixture};const p=url.startsWith('/motion/rigs/')?work+'/rigs/'+url.split('/').at(-1):pub+url;const bytes=await fs.readFile(p);return{ok:true,json:async()=>JSON.parse(bytes),arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)};};
const module=await import('data:text/javascript;base64,'+Buffer.from(source.replace("from 'three'","from 'file:///D:/codingclassfinal/ballondor/node_modules/three/build/three.module.js'")).toString('base64'));
await module.loadMotionLibrary();const report=[];
for(const [id,rig]of Object.entries(rigIndex.items)){
 const points=JSON.parse(await fs.readFile(pub+'/models/sculptures/'+id+'/points-color.json','utf8'));
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(points.positions,3));
 const object=new THREE.Points(geo,new THREE.PointsMaterial()),root=new THREE.Group();root.add(object);
 const controller=await module.createMotionRig(root,{playerId:id},{playerId:id,kind:'points'});
 const state=root.userData.motionRig;let restError=0;
 for(let j=0;j<19;j++){const mat=new THREE.Matrix4().fromArray(state.matrices,j*16);const original=new THREE.Vector3(.45,1.9,-.2);restError=Math.max(restError,original.clone().applyMatrix4(mat).distanceTo(original));}assert(restError<1e-5,id+' resting identity');
 controller.update(1,0,1);assert([...state.matrices].every(Number.isFinite));let deformation=0;const m=new THREE.Matrix4(),v=new THREE.Vector3(),out=new THREE.Vector3(),temp=new THREE.Vector3();
 for(let i=0;i<geo.attributes.position.count;i+=101){v.fromBufferAttribute(geo.attributes.position,i);out.set(0,0,0);for(let j=0;j<4;j++){const ix=geo.attributes.archiveSkinIndex.array[i*4+j],w=geo.attributes.archiveSkinWeight.array[i*4+j];m.fromArray(state.matrices,ix*16);temp.copy(v).applyMatrix4(m);out.addScaledVector(temp,w);}assert([out.x,out.y,out.z].every(Number.isFinite));deformation=Math.max(deformation,out.distanceTo(v));}
 assert(deformation>.05,id+' bone deformation');controller.reset();assert(state.bones.every(b=>b.quaternion.equals(new THREE.Quaternion())));
 const shader={uniforms:{},vertexShader:THREE.ShaderLib.points.vertexShader,fragmentShader:THREE.ShaderLib.points.fragmentShader};object.material.onBeforeCompile(shader);assert(shader.vertexShader.includes('archiveSkin()*vec4(transformed,1.0)'));assert(shader.uniforms.archiveBones.value.length===304);
 const sk=await module.createPlayerSkeleton(id,0xff8844);sk.update(1);assert(sk.getJointPositions().length===19);assert(sk.getJointPositions().every(v=>[v.x,v.y,v.z].every(Number.isFinite)));sk.reset();sk.dispose();
 // Genuine exported armature: 19 bones, four normalized influences, source node transforms identity.
 const b=await fs.readFile(work+'/rigs/'+id+'-rigged.glb'),n=b.readUInt32LE(12),gltf=JSON.parse(b.subarray(20,20+n));assert(gltf.skins[0].joints.length===19);assert(gltf.nodes.filter(n=>n.mesh!==undefined).every(n=>!n.matrix&&!n.rotation&&!n.translation&&!n.scale));
 report.push({id,joints:19,influences:4,restError,maxDiagnosticDisplacement:deformation,skinExport:true,finite:true});controller.dispose();geo.dispose();object.material.dispose();
}
await fs.writeFile(work+'/runtime-verification.json',JSON.stringify({scope:'Binding and diagnostic-pose tests; synthetic fixture only, not MotionBricks generation validation',players:48,passed:report.length,results:report},null,2));console.log(JSON.stringify({players:48,passed:report.length,worstRestError:Math.max(...report.map(r=>r.restError))}));

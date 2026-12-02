import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import * as THREE from 'file:///D:/codingclassfinal/ballondor/node_modules/three/build/three.module.js';
const args={};for(let i=2;i<process.argv.length;i+=2)args[process.argv[i].slice(2)]=process.argv[i+1];
const publicRoot='D:/codingclassfinal/ballondor/public',rigdir=args.rigdir||publicRoot+'/motion/rigs';
globalThis.fetch=async url=>{const file=url.startsWith('/motion/rigs')?path.join(rigdir,path.basename(url)):path.join(publicRoot,url),data=await fs.readFile(file);return{ok:true,json:async()=>JSON.parse(data),arrayBuffer:async()=>data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)};};
const source=(await fs.readFile(args.runtime||publicRoot+'/motion-rig.js','utf8')).replace("from 'three'","from 'file:///D:/codingclassfinal/ballondor/node_modules/three/build/three.module.js'");
const api=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const {rigs,library}=await api.loadMotionLibrary(),report={scope:'Every original animation frame: bone lengths, rigid transforms, finite dual quaternions, normalized weights, reset and loop continuity. Surface and material inspection is recorded separately.',players:[],frames:0};
for(const [id,rig] of Object.entries(rigs)){
 const root=new THREE.Group(),ctrl=await api.createMotionRig(root,{playerId:id},{playerId:id}),state=root.userData.motionRig;
 const rest=rig.positions.map(p=>new THREE.Vector3().fromArray(p)),lengths=rig.parents.map((p,i)=>p>=0?rest[i].distanceTo(rest[p]):0);
 const item={id,actions:ctrl.profile.actions.map(a=>a.id),frames:0,maxBoneLengthError:0,maxRigidTransformError:0,maxLoopJointDistance:0,maxContactResidual:0};
 for(const spec of [...rig.meshWeights,rig.pointWeights]){
  const data=await fs.readFile(path.join(rigdir,path.basename(spec.url))),indices=new Uint8Array(data.buffer,data.byteOffset,spec.count*4),weights=new Float32Array(data.buffer.slice(data.byteOffset+spec.indexBytes,data.byteOffset+data.byteLength));
  assert.equal(weights.length,spec.count*4,id+' weight size');
  for(let v=0;v<spec.count;v++){let sum=0;for(let k=0;k<4;k++){const o=v*4+k;assert.ok(indices[o]<19&&Number.isFinite(weights[o])&&weights[o]>=0,id+' invalid weight');sum+=weights[o];}assert.ok(Math.abs(sum-1)<2e-6,id+' normalized weights');}
 }
 for(let a=0;a<3;a++){
  const clip=library.clips[ctrl.profile.actions[a].id],fps=clip.fps||30,duration=(clip.frames.length-1)/fps;
  for(let frame=0;frame<clip.frames.length;frame++){
   ctrl.update(frame/fps,a);const joints=ctrl.getJointPositions();
   for(let j=0;j<19;j++){
    const parent=rig.parents[j];if(parent>=0)item.maxBoneLengthError=Math.max(item.maxBoneLengthError,Math.abs(joints[j].distanceTo(joints[parent])-lengths[j]));
    assert.ok(state.bones[j].scale.equals(new THREE.Vector3(1,1,1)),id+' scaled bone');
    const m=new THREE.Matrix4().fromArray(state.matrices,j*16),det=Math.abs(m.determinant()-1);item.maxRigidTransformError=Math.max(item.maxRigidTransformError,det);
   }
   assert.ok([...state.real,...state.dual,...state.matrices].every(Number.isFinite),id+' non-finite transform');
   for(const error of state.contactErrors||[])item.maxContactResidual=Math.max(item.maxContactResidual,error.distance);
   item.frames++;report.frames++;
  }
  ctrl.update(duration-1e-5,a);const end=ctrl.getJointPositions();ctrl.update(0,a);const start=ctrl.getJointPositions();
  end.forEach((p,j)=>item.maxLoopJointDistance=Math.max(item.maxLoopJointDistance,p.distanceTo(start[j])));
 }
 ctrl.reset();ctrl.getJointPositions().forEach((p,j)=>assert.ok(p.distanceTo(rest[j])<1e-6,id+' reset mismatch'));
 assert.ok(item.maxBoneLengthError<1e-6,id+' bone length changed');assert.ok(item.maxRigidTransformError<2e-6,id+' transform scaling');assert.ok(item.maxLoopJointDistance<1e-4,id+' loop jump');
 assert.ok(item.maxContactResidual<1e-4,id+' source contact cannot be reached without stretching');
 report.players.push(item);ctrl.dispose();console.log('PASS',id,item.frames,'contact residual',item.maxContactResidual.toFixed(6));
}
assert.equal(report.players.length,48);report.passed=true;await fs.writeFile(args.out||'rig-invariants.json',JSON.stringify(report,null,2));console.log(JSON.stringify({players:48,actions:144,frames:report.frames,passed:true}));

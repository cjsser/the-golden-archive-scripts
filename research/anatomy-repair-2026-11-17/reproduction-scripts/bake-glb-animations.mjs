import fs from 'node:fs/promises';import * as THREE from 'file:///D:/codingclassfinal/ballondor/node_modules/three/build/three.module.js';
const work='C:/Users/janch/Documents/Codex/2026-11-05/g/work/anatomy-repair',rigdir=process.argv[2];if(!rigdir)throw Error('Pass the reviewed rig directory.');
const source=(await fs.readFile(work+'/motion-rig.js','utf8')).replace("from 'three'","from 'file:///D:/codingclassfinal/ballondor/node_modules/three/build/three.module.js'");
globalThis.fetch=async u=>{const p=u==='/motion/library.json'?'D:/codingclassfinal/ballondor/public/motion/library.json':rigdir+'/'+u.split('/').at(-1),b=await fs.readFile(p);return{ok:true,json:async()=>JSON.parse(b),arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};};
const api=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));const{rigs,library}=await api.loadMotionLibrary();
for(const id of Object.keys(rigs)){
 const root=new THREE.Group(),ctrl=await api.createMotionRig(root,{playerId:id},{playerId:id}),state=root.userData.motionRig,path=rigdir+'/'+id+'-rigged.glb';
 const file=await fs.readFile(path),jl=file.readUInt32LE(12),doc=JSON.parse(file.subarray(20,20+jl));let binary=Buffer.from(file.subarray(28+jl));
 function append(array,count,type){const pad=(4-binary.length%4)%4;if(pad)binary=Buffer.concat([binary,Buffer.alloc(pad)]);const offset=binary.length,bytes=Buffer.from(array.buffer,array.byteOffset,array.byteLength);binary=Buffer.concat([binary,bytes]);const vi=doc.bufferViews.length;doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length});const ai=doc.accessors.length;doc.accessors.push({bufferView:vi,componentType:5126,count,type});return ai;}
 doc.animations=[];
 for(let a=0;a<3;a++){
  const action=ctrl.profile.actions[a],clip=library.clips[action.id],count=clip.frames.length,times=new Float32Array(count),rot=Array.from({length:19},()=>new Float32Array(count*4)),translation=new Float32Array(count*3);
  for(let frame=0;frame<count;frame++){const time=frame/(clip.fps||30);times[frame]=time;ctrl.update(time,a);state.bones.forEach((b,j)=>b.quaternion.toArray(rot[j],frame*4));state.bones[0].position.toArray(translation,frame*3);}
  const timeAccessor=append(times,count,'SCALAR');doc.accessors[timeAccessor].min=[0];doc.accessors[timeAccessor].max=[times[count-1]];
  const animation={name:action.label,samplers:[],channels:[],extras:{source:'NVIDIA MotionBricks SOMA inference, anatomical local-joint retarget and source-contact IK v3',clipId:action.id,notPlayerMotionCapture:true}};
  function channel(data,type,node,path){const out=append(data,count,type),sampler=animation.samplers.length;animation.samplers.push({input:timeAccessor,output:out,interpolation:'LINEAR'});animation.channels.push({sampler,target:{node,path}});}
  for(let j=0;j<19;j++)channel(rot[j],'VEC4',doc.skins[0].joints[j],'rotation');channel(translation,'VEC3',doc.skins[0].joints[0],'translation');doc.animations.push(animation);
 }
 doc.buffers[0].byteLength=binary.length;let json=Buffer.from(JSON.stringify(doc));json=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]);binary=Buffer.concat([binary,Buffer.alloc((4-binary.length%4)%4)]);
 const head=Buffer.alloc(20);head.writeUInt32LE(0x46546c67,0);head.writeUInt32LE(2,4);head.writeUInt32LE(28+json.length+binary.length,8);head.writeUInt32LE(json.length,12);head.writeUInt32LE(0x4e4f534a,16);const bh=Buffer.alloc(8);bh.writeUInt32LE(binary.length,0);bh.writeUInt32LE(0x004e4942,4);await fs.writeFile(path,Buffer.concat([head,json,bh,binary]));ctrl.dispose();
}
console.log('Baked 144 named MotionBricks-retargeted animations into 48 source-preserving rigged GLBs.');

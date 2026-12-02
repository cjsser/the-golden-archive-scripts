import fs from 'node:fs/promises';import * as THREE from 'file:///D:/codingclassfinal/ballondor/node_modules/three/build/three.module.js';
const work='C:/Users/janch/Documents/Codex/2026-11-05/g/work/motion-rigs',pub='D:/codingclassfinal/ballondor/public',lib=JSON.parse(await fs.readFile(work+'/../motionbricks-output/library.json','utf8'));
globalThis.fetch=async u=>{const p=u==='/motion/library.json'?work+'/../motionbricks-output/library.json':u.startsWith('/motion/rigs/')?work+'/rigs/'+u.split('/').at(-1):pub+u,b=await fs.readFile(p);return{ok:true,json:async()=>JSON.parse(b),arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};};
const source=(await fs.readFile(work+'/motion-rig.js','utf8')).replace("from 'three'","from 'file:///D:/codingclassfinal/ballondor/node_modules/three/build/three.module.js'"),module=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const report=[];
for(const id of ['lionel-messi','cristiano-ronaldo','lev-yashin','fabio-cannavaro','gerd-muller','zinedine-zidane']){
 const raw=JSON.parse(await fs.readFile(pub+'/models/sculptures/'+id+'/points-color.json','utf8')),geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(raw.positions,3));const object=new THREE.Points(geo,new THREE.PointsMaterial()),root=new THREE.Group();root.add(object);const controller=await module.createMotionRig(root,{playerId:id},{playerId:id,kind:'points'}),state=root.userData.motionRig;
 for(let a=0;a<3;a++){
  const action=controller.profile.actions[a],clip=lib.clips[action.id],t=(clip.frames.length-1)/(clip.fps||30)*.48;controller.update(t,a);const out=new Float32Array(raw.positions.length),v=new THREE.Vector3(),point=new THREE.Vector3(),temp=new THREE.Vector3(),matrix=new THREE.Matrix4();let maxDisplacement=0;
  for(let i=0;i<geo.attributes.position.count;i++){v.fromBufferAttribute(geo.attributes.position,i);point.set(0,0,0);for(let j=0;j<4;j++){const index=geo.attributes.archiveSkinIndex.array[i*4+j],w=geo.attributes.archiveSkinWeight.array[i*4+j];matrix.fromArray(state.matrices,index*16);temp.copy(v).applyMatrix4(matrix);point.addScaledVector(temp,w);}point.toArray(out,i*3);maxDisplacement=Math.max(maxDisplacement,point.distanceTo(v));}
  await fs.writeFile(work+'/'+id+'-'+action.id+'-animated.bin',new Uint8Array(out.buffer));report.push({id,action:action.id,time:t,maxDisplacement,finite:out.every(Number.isFinite)});
 }
 controller.dispose();geo.dispose();object.material.dispose();
}
await fs.writeFile(work+'/actual-motion-review.json',JSON.stringify(report,null,2));console.log(report);

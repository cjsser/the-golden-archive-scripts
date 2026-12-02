import fs from 'node:fs/promises';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
const work='C:/Users/janch/Documents/Codex/2026-11-05/g/work/motion-rigs',source=(await fs.readFile(work+'/motion-rig.js','utf8')).replace("from 'three'","from 'file:///D:/codingclassfinal/ballondor/node_modules/three/build/three.module.js'");
globalThis.fetch=async u=>{const path=u==='/motion/library.json'?work+'/../motionbricks-output/library.json':work+'/rigs/'+u.split('/').at(-1),b=await fs.readFile(path);return{ok:true,json:async()=>JSON.parse(b),arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};};
const api=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));const{rigs,library}=await api.loadMotionLibrary(),results=[],profiles={};
for(const id of Object.keys(rigs)){
 const profile=api.getMotionProfile(id);assert(profile.actions.length===3);assert(new Set(profile.actions.map(a=>a.id)).size===3);assert(profile.available);profiles[id]={playerId:id,actions:profile.actions,riggedUrl:rigs[id].riggedUrl};
 const controller=await api.createPlayerSkeleton(id);const rest=controller.getJointPositions();
 for(let a=0;a<3;a++){
  const action=profile.actions[a],clip=library.clips[action.id],duration=(clip.frames.length-1)/clip.fps;let movement=0;
  for(let s=0;s<10;s++){controller.update(duration*s/10,a);const points=controller.getJointPositions();assert(points.every(v=>[v.x,v.y,v.z].every(Number.isFinite)));movement=Math.max(movement,...points.map((p,i)=>p.distanceTo(rest[i])));}
  assert(movement>.005,id+'/'+action.id);controller.reset();assert(controller.getJointPositions().every((p,i)=>p.distanceTo(rest[i])<1e-5));results.push({player:id,action:action.id,finite:true,maxJointTravel:movement,resetExact:true});
 }
 controller.dispose();
}
const librarySHA=createHash('sha256').update(await fs.readFile(work+'/../motionbricks-output/library.json')).digest('hex');
await fs.writeFile(work+'/actual-library-verification.json',JSON.stringify({method:'Actual MotionBricks-generated library;10samples peraction, rigged joints, exactreset',librarySHA,players:48,actions:results.length,clips:Object.keys(library.clips),results},null,2));await fs.writeFile(work+'/rigs/profiles.json',JSON.stringify({version:1,librarySHA,items:profiles},null,2));console.log({players:48,actions:results.length,clips:Object.keys(library.clips).length,passed:true});

import {registerHooks} from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const root='D:/codingclassfinal/ballondor/public',stage=path.resolve(import.meta.dirname,'../public');
registerHooks({resolve(s,c,next){if(s==='three')return next('file:///D:/codingclassfinal/ballondor/node_modules/three/build/three.module.js',c);if(s.startsWith('three/addons/'))return next('file:///D:/codingclassfinal/ballondor/node_modules/three/examples/jsm/'+s.slice(13),c);return next(s,c);}});
globalThis.fetch=async url=>{let p=stage+url;if(!fs.existsSync(p))p=root+url;try{const b=fs.readFileSync(p);return{ok:true,status:200,json:async()=>JSON.parse(b),arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};}catch{return{ok:false,status:404};}};
const {createNeutralState}=await import('../public/neutral-motion.js');const{loadMotionLibrary,getMotionProfile}=await import('../public/motion-rig.js');
const {library}=await loadMotionLibrary();let p=stage+'/motion/neutral-v2/lionel-messi/rig.json';if(!fs.existsSync(p))p=root+'/motion/neutral-v2/lionel-messi/rig.json';
const spec=JSON.parse(fs.readFileSync(p)),state=createNeutralState(spec,library,getMotionProfile('lionel-messi')),poses={};
for(const key of ['kick','run','header','crouch','celebrate']){const clip=library.clips[key],duration=(clip.frames.length-1)/(clip.fps||30); for(const phase of [.3,.5,.7]){state.update(duration*phase,key);poses[key+'-'+phase]={real:[...state.real],dual:[...state.dual],positions:state.positions.map(v=>v.toArray())};}}
fs.writeFileSync(path.resolve(import.meta.dirname,'../proof/messi-poses.json'),JSON.stringify(poses));console.log('Exported',Object.keys(poses).length,'poses');
if(process.argv.includes('--all')){
 const all={};for(const[key,clip]of Object.entries(library.clips)){all[key]=clip.frames.map((_,i)=>{state.update(i/(clip.fps||30),key);return{real:[...state.real],dual:[...state.dual]};});}
 fs.writeFileSync(path.resolve(import.meta.dirname,'../proof/messi-all-poses.json'),JSON.stringify(all));
}

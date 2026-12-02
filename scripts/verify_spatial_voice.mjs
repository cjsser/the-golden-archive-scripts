// Node unit tests with mock WebAudio. This is not a claim of audible/browser QA.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const args=process.argv.slice(2),argument=name=>args.includes(name)?args[args.indexOf(name)+1]:null;
const project=argument('--project')||fileURLToPath(new URL('../',import.meta.url));
const modulePath=argument('--module')||path.join(project,'public/spatial-voice.js');
const {createSpatialVoiceField,selectNeighborhood,recordingLevel,fieldMasterGain}=await import(pathToFileURL(modulePath));
const checks=[];
async function test(name,run){await run();checks.push({name,passed:true});console.log('PASS',name);}
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
const tick=()=>new Promise(r=>setTimeout(r,0));
const positions=Array.from({length:48},(_,i)=>({id:`player-${i}`,x:i,y:0,z:0}));
const players=positions.map(p=>({id:p.id,name:p.id,audio:[{status:'ready',url:`/media/audio/${p.id}.mp3`}]}));
class Parameter{value=0;calls=[];cancelScheduledValues(t){this.calls.push(['cancel',t]);}setTargetAtTime(v,t,c){this.value=v;this.calls.push(['target',v,t,c]);}setValueAtTime(v,t){this.value=v;this.calls.push(['value',v,t]);}}
class Node{disconnected=false;connections=[];connect(n){this.connections.push(n);}disconnect(){this.disconnected=true;}}
class Gain extends Node{gain=new Parameter();}
class Source extends Node{stops=[];starts=[];start(...args){this.starts.push(args);}stop(...args){this.stops.push(args);if(!args.length)this.onended?.();}}
class Panner extends Node{positionX=new Parameter();positionY=new Parameter();positionZ=new Parameter();}
class Context{
 state='suspended';currentTime=10;destination={};sources=[];gains=[];panners=[];decodes=0;resumeCalls=0;
 listener=Object.fromEntries(['positionX','positionY','positionZ','forwardX','forwardY','forwardZ','upX','upY','upZ'].map(n=>[n,new Parameter()]));
 createDynamicsCompressor(){const n=new Node();for(const k of['threshold','knee','ratio','attack','release'])n[k]=new Parameter();this.compressor=n;return n;}
 createAnalyser(){const n=new Node();n.getFloatTimeDomainData=a=>a.fill(0);return n;}
 createGain(){const node=new Gain();this.gains.push(node);return node;}
 createBufferSource(){const node=new Source();this.sources.push(node);return node;}
 createPanner(){const node=new Panner();this.panners.push(node);return node;}
 async resume(){this.resumeCalls++;this.state='running';this.onstatechange?.();}
 async decodeAudioData(){this.decodes++;return{duration:12};}
 async close(){this.state='closed';}
}
function harness(overrides={}){
 const context=new Context(),calls=[],states=[],errors=[];let factoryCalls=0;
 const field=createSpatialVoiceField(overrides.players||players,{
  contextFactory:()=>{factoryCalls++;return context;},
  fetchAudio:async(url,options)=>{calls.push({url,options});return{ok:true,status:200,arrayBuffer:async()=>new ArrayBuffer(4)};},
  onState:s=>states.push(s),onError:e=>errors.push(e),...overrides
 });
 return{field,context,calls,states,errors,factoryCalls:()=>factoryCalls};
}

await test('Nearest expansion includes the selected origin and reaches all 48',()=>{
 assert.deepEqual(selectNeighborhood(positions,'player-20',0),[]);
 assert.deepEqual(selectNeighborhood(positions,'player-20',.05),['player-20']);
 const neighborhood=selectNeighborhood(positions,'player-20',.36);
 assert.equal(neighborhood.length,7);assert.equal(neighborhood[0],'player-20');
 assert.deepEqual(new Set(neighborhood),new Set(['player-17','player-18','player-19','player-20','player-21','player-22','player-23']));
 assert.equal(selectNeighborhood(positions,'player-20',1).length,48);
 assert.deepEqual(selectNeighborhood(positions,'missing',1),[]);
 for(let i=1;i<=100;i++){const a=selectNeighborhood(positions,'player-20',(i-1)/100),b=selectNeighborhood(positions,'player-20',i/100);assert.ok(a.every(id=>b.includes(id)));}
});
await test('Tie order is deterministic; invalid coordinates and duplicate IDs are handled',()=>{
 const p=[{id:'origin',x:0,y:0,z:0},{id:'b',x:1,y:0,z:0},{id:'a',x:-1,y:0,z:0},{id:'invalid',x:NaN,y:0,z:0},{id:'a',x:-1,y:0,z:0}];
 assert.deepEqual(selectNeighborhood(p,'origin',1),['origin','a','b']);
 assert.deepEqual(selectNeighborhood(p,'origin',-1),[]);
});
await test('Position setup does not unlock audio or download originals',async()=>{
 const h=harness();await h.field.setPositions(positions);await h.field.setIntensity(.36);
 assert.equal(h.factoryCalls(),0);assert.equal(h.calls.length,0);h.field.dispose();
});
await test('A sound-marker click starts exactly one original from time zero and loops it',async()=>{
 const h=harness();await h.field.setPositions(positions);await h.field.setSelection('player-20');
 assert.equal(h.factoryCalls(),1);assert.equal(h.context.resumeCalls,1);assert.equal(h.calls[0].url,'/media/audio/player-20.mp3');
 assert.deepEqual(h.field.getState().playingIds,['player-20']);assert.equal(h.context.sources[0].loop,true);assert.deepEqual(h.context.sources[0].starts,[[0,0]]);
 assert.equal(h.context.panners[0].positionX.value,20);assert.equal(h.context.panners[0].positionY.value,1.5);h.field.dispose();
});
await test('Intensity expands to 48 without duplicate sources and preserves equal-power voice energy and raises master loudness',async()=>{
 const h=harness();await h.field.setPositions(positions);await h.field.setSelection('player-20');await h.field.setIntensity(.36);assert.equal(h.field.getState().playingIds.length,7);
 await h.field.setIntensity(1);assert.equal(h.field.getState().playingIds.length,48);assert.equal(h.calls.length,48);assert.equal(h.context.sources.length,48);
 const power=h.context.gains.slice(1).reduce((s,g)=>s+g.gain.value**2,0);assert.ok(Math.abs(power-1)<1e-8);assert.equal(h.context.gains[0].gain.value,fieldMasterGain(1));assert.ok(fieldMasterGain(1)>fieldMasterGain(.05)*1.8);assert.ok(h.context.panners.every(p=>p.rolloffFactor===0));assert.equal(h.context.compressor.ratio.value,20);
 await h.field.setIntensity(1);assert.equal(h.context.sources.length,48);h.field.dispose();
});
await test('Changing origin uses its neighborhood, fades departures, and reuses decoded buffers',async()=>{
 const h=harness();await h.field.setPositions(positions);await h.field.setSelection('player-0');await h.field.setIntensity(.36);
 await h.field.setSelection('player-47');assert.deepEqual(new Set(h.field.getState().playingIds),new Set(selectNeighborhood(positions,'player-47',.36)));
 assert.ok(h.context.sources[0].stops.some(args=>args[0]===10.22));const downloads=h.calls.length;
 await h.field.setSelection('player-0');assert.equal(h.calls.length,downloads);h.field.dispose();
});
await test('Zero stops every current or fading source immediately and resets selection',async()=>{
 const h=harness();await h.field.setPositions(positions);await h.field.setSelection('player-20');await h.field.setIntensity(1);await h.field.setIntensity(.05);await h.field.setIntensity(0);
 const s=h.field.getState();assert.equal(s.selectedId,null);assert.equal(s.intensity,0);assert.deepEqual(s.activeIds,[]);assert.deepEqual(s.playingIds,[]);
 assert.ok(h.context.sources.every(s=>s.stops.some(args=>args.length===0)&&s.disconnected));h.field.dispose();
});
await test('A delayed fetch cannot resurrect playback after zero',async()=>{
 const request=deferred();let signal;const h=harness({fetchAudio:(_,{signal:s})=>{signal=s;return request.promise;}});
 await h.field.setPositions(positions);const selecting=h.field.setSelection('player-0');await tick();assert.ok(signal);
 await h.field.setIntensity(0);assert.equal(signal.aborted,true);request.resolve({ok:true,arrayBuffer:async()=>new ArrayBuffer(4)});await selecting;
 assert.equal(h.context.sources.length,0);assert.equal(h.field.getState().playingIds.length,0);h.field.dispose();
});
await test('A delayed decode cannot resurrect playback after leaving the layer',async()=>{
 const decoding=deferred(),h=harness();h.context.decodeAudioData=()=>decoding.promise;
 await h.field.setPositions(positions);const selecting=h.field.setSelection('player-0');await tick();h.field.dispose();decoding.resolve({duration:12});await selecting;
 assert.equal(h.context.sources.length,0);assert.equal(h.context.state,'closed');assert.equal(h.field.getState().disposed,true);
});
await test('Rapid origin changes discard old loads but preserve the newest recording',async()=>{
 const requests=new Map();const h=harness({fetchAudio:url=>{const d=deferred();requests.set(url,d);return d.promise;}});
 await h.field.setPositions(positions);const first=h.field.setSelection('player-0');await tick();const second=h.field.setSelection('player-47');await tick();
 for(const d of requests.values())d.resolve({ok:true,arrayBuffer:async()=>new ArrayBuffer(4)});await Promise.all([first,second]);
 assert.deepEqual(h.field.getState().playingIds,['player-47']);assert.equal(h.context.sources.length,1);h.field.dispose();
});
await test('Missing originals never fall back to synthetic speech and surface an error',async()=>{
 const h=harness({players:[{id:'player-0',name:'Example',audio:[{status:'ready',url:'/media/generated-voice/example.wav'}]}]});
 await h.field.setPositions(positions);await h.field.setSelection('player-0');assert.equal(h.calls.length,0);assert.equal(h.context.sources.length,0);assert.match(h.errors[0].message,/No original/);h.field.dispose();
});
await test('HTTP and audio-context errors are exposed and retryable',async()=>{
 let fail=true;const h=harness({fetchAudio:async()=>fail?{ok:false,status:404}:{ok:true,arrayBuffer:async()=>new ArrayBuffer(4)}});
 await h.field.setPositions(positions);await h.field.setSelection('player-0');assert.match(h.errors[0].message,/404/);fail=false;await h.field.setSelection('player-0');assert.equal(h.field.getState().errors.length,0);assert.equal(h.field.getState().playingIds.length,1);h.field.dispose();
 const failed=harness({contextFactory:()=>{throw new Error('Audio unavailable');}});await failed.field.setPositions(positions);await failed.field.setSelection('player-0');assert.match(failed.field.getState().contextError,/unavailable/);failed.field.dispose();
});
await test('Listener position and orientation follow the camera',async()=>{
 const h=harness();await h.field.setPositions(positions);await h.field.setSelection('player-0');h.field.syncListener({x:1,y:2,z:3},{x:1,y:2,z:0});
 assert.equal(h.context.listener.positionX.value,1);assert.equal(h.context.listener.positionY.value,2);assert.equal(h.context.listener.forwardZ.value,-1);assert.equal(h.context.listener.upY.value,1);h.field.dispose();
});
await test('All 48 archive players resolve to installed original audio files',async()=>{
 const archive=JSON.parse(await fs.readFile(path.join(project,'data/archive.json'),'utf8'));assert.equal(archive.players.length,48);
 for(const p of archive.players){const a=p.audio?.find(a=>a.status==='ready'&&a.url?.startsWith('/media/audio/'));assert.ok(a,`${p.name} original`);assert.ok((await fs.stat(path.join(project,'public',a.url))).size>1000);}
});
await test('Playback gain matches active speech level without raising silence or modifying buffers',()=>{const data=Float32Array.from({length:48000},(_,i)=>i<12000?0:.1*Math.sin(i*.07));const before=data.slice(),level=recordingLevel({sampleRate:48000,getChannelData:()=>data});assert.ok(level.rms>.065&&level.rms<.075);assert.ok(level.gain>1.7&&level.gain<2.1);assert.deepEqual(data,before);});
console.log(JSON.stringify({passed:checks.length,total:checks.length,checks},null,2));
if(argument('--report'))await fs.writeFile(argument('--report'),JSON.stringify({passed:checks.length,total:checks.length,checks},null,2));

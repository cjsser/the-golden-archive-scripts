// Layer 3 plays only source-attributed originals from The Voice.
// AudioContext is lazy: only a selection or intensity gesture can unlock it.
const clamp=value=>Math.min(1,Math.max(0,Number(value)||0));
const lexical=(a,b)=>a<b?-1:a>b?1:0;
// Equal-power summation keeps a chorus of independent voices from vanishing.
// Historical files keep their dynamics; this is playback gain, never an edit.
export function recordingLevel(buffer){
 if(!buffer.getChannelData)return{rms:.13,gain:1};
 const samples=buffer.getChannelData(0),block=Math.max(1,Math.round(buffer.sampleRate*.04)),energies=[];
 for(let start=0;start<samples.length;start+=block){let power=0,end=Math.min(samples.length,start+block);for(let i=start;i<end;i++)power+=samples[i]*samples[i];energies.push(power/(end-start));}
 const ordered=[...energies].sort((a,b)=>a-b),gate=(ordered[Math.floor(ordered.length*.85)]||0)*.035;
 const audible=energies.filter(v=>v>Math.max(1e-8,gate)),rms=Math.sqrt(audible.reduce((a,b)=>a+b,0)/(audible.length||1));
 return{rms,gain:Math.min(6,Math.max(.25,.13/Math.max(.001,rms)))};
}
export const fieldMasterGain=intensity=>.66+.8*clamp(intensity);
export function selectNeighborhood(positions,selectedId,intensity){
 const level=clamp(intensity);if(!selectedId||!level)return[];
 const unique=new Map();for(const p of positions||[])if(p?.id&&[p.x,p.y,p.z].every(Number.isFinite))unique.set(p.id,p);
 const origin=unique.get(selectedId);if(!origin)return[];
 const distance=p=>(p.x-origin.x)**2+(p.y-origin.y)**2+(p.z-origin.z)**2;
 const ordered=[...unique.values()].sort((a,b)=>a.id===selectedId?-1:b.id===selectedId?1:distance(a)-distance(b)||lexical(a.id,b.id));
 return ordered.slice(0,1+Math.floor((ordered.length-1)*level*level)).map(p=>p.id);
}

export function createSpatialVoiceField(players,options={}){
 const {onState=()=>{},onError=()=>{}}=options;
 const fetchAudio=options.fetchAudio||((...args)=>fetch(...args));
 const contextFactory=options.contextFactory||(()=>{const Constructor=globalThis.AudioContext||globalThis.webkitAudioContext;if(!Constructor)throw new Error('Spatial audio is unavailable in this browser. Please use Edge or Chrome.');return new Constructor({latencyHint:'interactive'});});
 const people=new Map(players.map(p=>[p.id,p]));
 const recordings=new Map(players.map(p=>[p.id,p.audio?.find(a=>a.status==='ready'&&typeof a.url==='string'&&a.url.startsWith('/media/audio/'))]));
 const positions=new Map(),buffers=new Map(),levels=new Map(),pending=new Map(),voices=new Map(),errors=new Map(),retiring=new Set();
 let context=null,master=null,compressor=null,analyser=null,meter=null,energy=0,disposed=false,selectedId=null,intensity=0,generation=0,activeIds=[],contextError='',notifyQueued=false;
 function getState(){return{selectedId,intensity,activeIds:[...activeIds],playingIds:[...voices.keys()],loadingIds:[...pending.keys()].filter(id=>activeIds.includes(id)),errors:[...errors].map(([id,message])=>({id,message})),audioState:disposed?'closed':context?.state||'idle',contextError,disposed};}
 function emit(){if(notifyQueued||disposed)return;notifyQueued=true;queueMicrotask(()=>{notifyQueued=false;if(!disposed)onState(getState());});}
 function report(id,error){const message=`${people.get(id)?.name||'Original recording'}: ${error.message||error}`;errors.set(id,message);onError({id,message});emit();}
 function param(value,to,smooth=true){if(!value)return;value.cancelScheduledValues(context.currentTime);if(smooth)value.setTargetAtTime(to,context.currentTime,.055);else value.setValueAtTime(to,context.currentTime);}
 function positionVoice(voice,p){if(!p)return;const n=voice.panner;if(n.positionX){param(n.positionX,p.x,false);param(n.positionY,p.y+1.5,false);param(n.positionZ,p.z,false);}else n.setPosition(p.x,p.y+1.5,p.z);}
 function disconnect(voice){for(const node of[voice.source,voice.gain,voice.panner])try{node.disconnect();}catch{}retiring.delete(voice);}
 function endVoice(id,immediate=false){const voice=voices.get(id);if(!voice)return;voices.delete(id);if(immediate){try{voice.source.stop();}catch{}disconnect(voice);}else{retiring.add(voice);param(voice.gain.gain,0);try{voice.source.stop(context.currentTime+.22);}catch{disconnect(voice);}}}
 function rebalance(){
  const weight=id=>id===selectedId?1.65:1,power=Math.sqrt([...voices.keys()].reduce((sum,id)=>sum+weight(id)**2,0))||1;
  for(const[id,voice]of voices)param(voice.gain.gain,(levels.get(id)?.gain||1)*weight(id)/power);
  if(master)param(master.gain,fieldMasterGain(intensity));
 }
 async function unlock(){if(disposed)return false;try{
  if(!context){
   context=contextFactory();master=context.createGain();master.gain.value=fieldMasterGain(intensity);
   compressor=context.createDynamicsCompressor();compressor.threshold.value=-5;compressor.knee.value=3;compressor.ratio.value=20;compressor.attack.value=.003;compressor.release.value=.12;
   analyser=context.createAnalyser();analyser.fftSize=512;analyser.smoothingTimeConstant=.7;meter=new Float32Array(analyser.fftSize);
   master.connect(compressor);compressor.connect(analyser);analyser.connect(context.destination);context.onstatechange=emit;
  }
  if(context.state==='suspended')await context.resume();if(disposed)return false;
  if(context.state!=='running')throw new Error('Audio is paused by the browser. Click a sound marker to enable it.');
  contextError='';emit();return true;
 }catch(error){if(!disposed){contextError=error.message||String(error);onError({id:null,message:contextError});emit();}return false;}}
 function load(id){
  if(buffers.has(id))return Promise.resolve(buffers.get(id));if(pending.has(id))return pending.get(id).promise;
  const recording=recordings.get(id);if(!recording)return Promise.reject(new Error('No original historical recording is installed.'));
  const task={controller:new AbortController(),promise:null};
  task.promise=(async()=>{
   const response=await fetchAudio(recording.url,{signal:task.controller.signal});if(!response.ok)throw new Error(`The original recording could not load (${response.status}).`);
   const data=await response.arrayBuffer();if(disposed||task.controller.signal.aborted)throw new DOMException('Cancelled','AbortError');
   const buffer=await context.decodeAudioData(data);if(disposed||task.controller.signal.aborted)throw new DOMException('Cancelled','AbortError');
   if(!buffer||!Number.isFinite(buffer.duration)||buffer.duration<=0)throw new Error('The recording contains no playable audio.');
   levels.set(id,recordingLevel(buffer));buffers.set(id,buffer);return buffer;
  })().finally(()=>{if(pending.get(id)===task)pending.delete(id);emit();});
  pending.set(id,task);emit();return task.promise;
 }
 function start(id,buffer){
  if(disposed||voices.has(id)||!activeIds.includes(id))return;
  const source=context.createBufferSource(),gain=context.createGain(),panner=context.createPanner();source.buffer=buffer;source.loop=true;
  // Camera retreat changes direction, not the user's chosen sound intensity.
  panner.panningModel='HRTF';panner.distanceModel='inverse';panner.refDistance=18;panner.maxDistance=160;panner.rolloffFactor=0;gain.gain.value=0;
  source.connect(gain);gain.connect(panner);panner.connect(master);const voice={source,gain,panner};positionVoice(voice,positions.get(id));
  source.onended=()=>disconnect(voice);voices.set(id,voice);
  // Every new original starts at its beginning and loops independently.
  source.start(0,0);errors.delete(id);rebalance();emit();
 }
 async function reconcile(activate=false){
  if(disposed)return getState();const run=++generation;activeIds=selectNeighborhood([...positions.values()],selectedId,intensity);const wanted=new Set(activeIds);
  for(const id of voices.keys())if(!wanted.has(id))endVoice(id,!activeIds.length);
  for(const[id,task]of pending)if(!wanted.has(id)){pending.delete(id);task.controller.abort();}
  for(const id of errors.keys())if(!wanted.has(id))errors.delete(id);rebalance();emit();
  if(!activeIds.length)return getState();if(activate?!await unlock():!context||context.state!=='running')return getState();if(disposed||run!==generation)return getState();
  await Promise.all(activeIds.map(async id=>{if(voices.has(id))return;try{const buffer=await load(id);if(!disposed&&run===generation&&activeIds.includes(id))start(id,buffer);}catch(error){if(!disposed&&run===generation&&activeIds.includes(id)&&error.name!=='AbortError')report(id,error);}}));
  emit();return getState();
 }
 function stop(){generation++;intensity=0;energy=0;selectedId=null;activeIds=[];contextError='';errors.clear();for(const id of[...voices.keys()])endVoice(id,true);for(const voice of[...retiring]){try{voice.source.stop();}catch{}disconnect(voice);}for(const task of pending.values())task.controller.abort();pending.clear();emit();return getState();}
 function syncListener(cameraPosition,target){
  if(!context||disposed||!cameraPosition)return;const coords=value=>Array.isArray(value)?value:[value.x,value.y,value.z];const[x,y,z]=coords(cameraPosition);if(![x,y,z].every(Number.isFinite))return;
  const destination=target?coords(target):[x,y,z-1],delta=[destination[0]-x,destination[1]-y,destination[2]-z],length=Math.hypot(...delta)||1;
  const[fx,fy,fz]=delta.map(v=>v/length),listener=context.listener;
  if(listener.positionX){for(const[name,value]of Object.entries({positionX:x,positionY:y,positionZ:z,forwardX:fx,forwardY:fy,forwardZ:fz,upX:0,upY:1,upZ:0}))param(listener[name],value,false);}else{listener.setPosition(x,y,z);listener.setOrientation(fx,fy,fz,0,1,0);}
 }
 return{
  setSelection(id){if(disposed)return Promise.resolve(getState());if(!people.has(id)||!positions.has(id)){stop();return Promise.resolve(getState());}selectedId=id;if(!intensity)intensity=.05;return reconcile(true);},
  setIntensity(value){if(disposed)return Promise.resolve(getState());intensity=clamp(value);if(!intensity){stop();return Promise.resolve(getState());}return reconcile(true);},
  setPositions(values){positions.clear();for(const p of values||[])if(people.has(p.id)&&[p.x,p.y,p.z].every(Number.isFinite))positions.set(p.id,{id:p.id,x:p.x,y:p.y,z:p.z});for(const[id,voice]of voices)positionVoice(voice,positions.get(id));return reconcile(false);},
  getEnergy(){if(!voices.size||!analyser)return 0;analyser.getFloatTimeDomainData(meter);let sum=0;for(const v of meter)sum+=v*v;const target=Math.min(1,Math.sqrt(sum/meter.length)*4);energy+=(target-energy)*(target>energy?.3:.08);return energy;},
  syncListener,stop,getState,
  dispose(){if(disposed)return;stop();disposed=true;buffers.clear();levels.clear();if(context){context.onstatechange=null;for(const n of[master,compressor,analyser])try{n?.disconnect();}catch{}try{Promise.resolve(context.close()).catch(()=>{});}catch{}}}
 };
}

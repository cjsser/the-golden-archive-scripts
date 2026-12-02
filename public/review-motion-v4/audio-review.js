import {recordingLevel,fieldMasterGain,selectNeighborhood} from './spatial-voice.js';
import {museumPositions} from './motion-layout.js';
const db=v=>20*Math.log10(Math.max(v,1e-9));
function metrics(buffer){let sum=0,peak=0,n=0;for(let ch=0;ch<buffer.numberOfChannels;ch++){const data=buffer.getChannelData(ch);for(let i=24000;i<data.length;i++){sum+=data[i]**2;peak=Math.max(peak,Math.abs(data[i]));n++;}}return{rms:db(Math.sqrt(sum/n)),peak:db(peak)};}
function wav(buffer){const length=buffer.length,bytes=new ArrayBuffer(44+length*4),view=new DataView(bytes),text=(o,s)=>{for(let i=0;i<s.length;i++)view.setUint8(o+i,s.charCodeAt(i))};text(0,'RIFF');view.setUint32(4,bytes.byteLength-8,true);text(8,'WAVEfmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,2,true);view.setUint32(24,buffer.sampleRate,true);view.setUint32(28,buffer.sampleRate*4,true);view.setUint16(32,4,true);view.setUint16(34,16,true);text(36,'data');view.setUint32(40,length*4,true);const l=buffer.getChannelData(0),r=buffer.getChannelData(1);for(let i=0;i<length;i++){view.setInt16(44+i*4,Math.max(-1,Math.min(1,l[i]))*32767,true);view.setInt16(46+i*4,Math.max(-1,Math.min(1,r[i]))*32767,true);}return URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));}
document.querySelector('#measure').onclick=async()=>{const status=document.querySelector('#status');try{
 document.querySelector('#measure').disabled=true;status.textContent='Loading the 48 original recordings…';
 const {players}=await fetch('/api/archive').then(r=>r.json()),positions=museumPositions(players),byId=new Map(positions.map(p=>[p.id,p]));const context=new AudioContext({sampleRate:24000});
 const buffers=new Map();await Promise.all(players.map(async p=>{const item=p.audio.find(a=>a.status==='ready'&&a.url.startsWith('/media/audio/'));const b=await context.decodeAudioData(await fetch(item.url).then(r=>r.arrayBuffer()));buffers.set(p.id,b);}));await context.close();
 const rows=[];
 for(const intensity of[.05,.36,.72,1]){
  const ids=selectNeighborhood(positions,'gerd-muller',intensity);status.textContent=`Measuring ${ids.length} original voices…`;
  async function render(repaired){const c=new OfflineAudioContext(2,24000*12,24000),master=c.createGain();master.gain.value=repaired?fieldMasterGain(intensity):.8;
   if(repaired){const limiter=c.createDynamicsCompressor();limiter.threshold.value=-5;limiter.knee.value=3;limiter.ratio.value=20;limiter.attack.value=.003;limiter.release.value=.12;master.connect(limiter);limiter.connect(c.destination);}else master.connect(c.destination);
   c.listener.positionX.value=47;c.listener.positionY.value=38;c.listener.positionZ.value=63;const norm=Math.hypot(47,36.5,63);c.listener.forwardX.value=-47/norm;c.listener.forwardY.value=-36.5/norm;c.listener.forwardZ.value=-63/norm;
   const sum=repaired?Math.sqrt(1.65**2+ids.length-1):ids.length+1;
   for(const [i,id]of ids.entries()){const source=c.createBufferSource(),gain=c.createGain(),pan=c.createPanner();source.buffer=buffers.get(id);source.loop=true;gain.gain.value=(i===0?(repaired?1.65:2):1)/sum*(repaired?recordingLevel(source.buffer).gain:1);pan.panningModel='HRTF';pan.distanceModel='inverse';pan.refDistance=18;pan.maxDistance=160;pan.rolloffFactor=repaired?0:.45;const p=byId.get(id);pan.positionX.value=p.x;pan.positionY.value=1.5;pan.positionZ.value=p.z;source.connect(gain);gain.connect(pan);pan.connect(master);source.start(0);}
   return c.startRendering();}
  const before=metrics(await render(false)),result=await render(true),after=metrics(result),row={count:ids.length,intensity,before,after,difference:after.rms-before.rms};rows.push(row);
  const tr=document.createElement('tr');for(const t of[ids.length,Math.round(intensity*100)+'%',before.rms.toFixed(2)+' dBFS',after.rms.toFixed(2)+' dBFS',after.peak.toFixed(2)+' dBFS','+'+row.difference.toFixed(2)+' dB']){const td=document.createElement('td');td.textContent=t;tr.append(td);}document.querySelector('tbody').append(tr);
  if(intensity===1){const title=document.createElement('p');title.textContent='48 voices / repaired mix';const audio=document.createElement('audio');audio.controls=true;audio.src=wav(result);document.querySelector('#playback').append(title,audio);}
 }
 const increasing=rows.every((r,i)=>!i||r.after.rms>rows[i-1].after.rms),noClip=rows.every(r=>r.after.peak<-.1);status.textContent=`${increasing&&noClip?'PASS':'REVIEW'} — loudness increases with intensity: ${increasing}; no clipped output peaks: ${noClip}.`;document.body.dataset.results=JSON.stringify(rows);
 }catch(e){status.textContent='ERROR: '+e.message;console.error(e);}};

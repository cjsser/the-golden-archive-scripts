import {createDrawingStage} from './drawing-stage.js';
import {mountDrawingArchive} from './drawing-archive.js';
import {createMotionStage} from './motion-stage.js';
import {loadNeutralRig} from './neutral-motion.js';
import {loadMotionLibrary,getMotionProfile} from './motion-rig.js';

const $=(s,root=document)=>root.querySelector(s);
const $$=(s,root=document)=>[...root.querySelectorAll(s)];
const clean=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function mountSculptureMotion({container,view,playerId}){
 const modeRow=container.querySelector('[data-model-mode]')?.parentElement;if(!modeRow)return;
 const panel=document.createElement('section');panel.className='sculpture-motion';panel.setAttribute('aria-label','Movement studies and original pose');
 panel.innerHTML='<div class="label">MOVEMENT STUDIES <span>03 / MOTIONS</span></div><div class="motion-actions" role="group" aria-label="Choose a sculpture action"></div><p class="motion-note" role="status">Preparing the movement studies…</p>';
 modeRow.after(panel);let disposed=false,selected=null,request=0;
 const originalDispose=view.dispose;view.dispose=()=>{disposed=true;request++;originalDispose.call(view);};
 loadMotionLibrary().then(()=>{
  if(disposed)return;const profile=getMotionProfile(playerId);if(!profile?.available||profile.actions?.length!==3)throw new Error('Movement studies are unavailable for this sculpture. Refresh to retry.');
  $('.motion-actions',panel).innerHTML=profile.actions.slice(0,3).map((a,i)=>`<button type="button" data-motion="${i}" aria-pressed="false"><span>0${i+1}</span>${clean(a.label)}</button>`).join('')+'<button type="button" data-motion="original" class="active" aria-pressed="true"><span>04</span>Original</button>';
  if(profile.rig?.riggedUrl){const download=document.createElement('a');download.className='motion-download';download.href='/motion/neutral-v1/'+playerId+'/rigged-backup.glb';download.download='';download.textContent='Download animated sculpture ↓';panel.append(download);loadNeutralRig(playerId).then(spec=>{if(!disposed&&spec.riggedBackupUrl)download.href=spec.riggedBackupUrl;}).catch(()=>{});}
  $('.motion-note',panel).textContent='Choose a movement, or select Original to restore the static pose.';
  $$('[data-motion]',panel).forEach(button=>button.onclick=async()=>{
   const index=button.dataset.motion==='original'?null:Number(button.dataset.motion),next=selected===index?null:index,version=++request;selected=next;
   $$('[data-motion]',panel).forEach(b=>{const active=(b.dataset.motion==='original'?null:Number(b.dataset.motion))===selected;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
   $('.motion-note',panel).textContent=next===null?'Original sculpture · static pose.':'Preparing the skeleton…';
   try{await view.setMotion(next);if(disposed||version!==request)return;$('.motion-note',panel).textContent=next===null?'Original sculpture · static pose.':`${profile.actions[next].label} · looping movement study. Choose Original to restore the static pose.`;}
   catch(error){if(disposed||version!==request)return;selected=null;await view.setMotion(null);$$('[data-motion]',panel).forEach(b=>{const active=b.dataset.motion==='original';b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});$('.motion-note',panel).textContent=error.message||'This movement could not load. Please try again.';}
  });
 }).catch(error=>{if(!disposed)$('.motion-note',panel).textContent=error.message||'The motion library could not load. Refresh to retry.';});
}

export function mountMuseumLayers({players,sculptures,initialView,createLayer1,stopSpeech,onError}){
 const experience=$('#world-experience'),container=$('#museum'),subtitle=$('#main .archive-intro .sub-serif');
 const tabMarkup='<div class="museum-layer-tabs" role="tablist" aria-label="Museum layers">'+[1,2,3,4].map(n=>`<button type="button" role="tab" data-museum-layer="${n}" aria-selected="${n===1}" class="${n===1?'active':''}">Layer ${n}</button>`).join('')+'</div>';
 subtitle.insertAdjacentHTML('afterend',tabMarkup);
 const toolbar=document.createElement('div');toolbar.className='museum-layer-toolbar';toolbar.innerHTML=`<div class="motion-layer-controls" hidden><div class="layer-modes" role="group" aria-label="Movement appearance"><button type="button" class="active" data-layer-mode="plaster" aria-pressed="true">Plaster</button><button type="button" data-layer-mode="colour" aria-pressed="false">Colour</button><button type="button" data-layer-mode="particles" aria-pressed="false">Particles</button></div><label class="layer-intensity">INTENSITY <input id="layer-intensity" type="range" min="0" max="100" step="1" value="35" aria-label="Interaction intensity"><output for="layer-intensity">35%</output></label><div class="layer-playback"><button type="button" id="layer-pause">Pause</button><button type="button" id="layer-reset">Reset</button></div><button type="button" class="drawing-library-toggle" hidden aria-expanded="false">Match drawings</button><p class="layer-status" role="status">Select a player to begin.</p></div>`;
 experience.prepend(toolbar);
 const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='Select a player';placeholder.disabled=true;placeholder.hidden=true;$('#world-player').prepend(placeholder);
 const originalInfo=$('.world-information p').textContent,originalHint=$('.world-sequence small').textContent;
 let inner=initialView,layer=1,paused=false,disposed=false,layer1PlayerId=$('#world-player').value;
 const controls=$('.motion-layer-controls',toolbar),sequence=$('.world-sequence',container);
 const drawingArchive=mountDrawingArchive({experience,players,getView:()=>inner,onError});
 $('.drawing-library-toggle',toolbar).onclick=()=>{const open=drawingArchive.toggleLibrary();$('.drawing-library-toggle').setAttribute('aria-expanded',String(open));};
 function placeFullscreenControls(){
  const dock=document.fullscreenElement===experience&&layer!==1?sequence:toolbar;
  if(controls.parentElement!==dock)dock.append(controls);
 }
 experience.addEventListener('fullscreenchange',placeFullscreenControls);
 function clearAudio(){stopSpeech?.();$$('#chat-log audio,#chat-original audio').forEach(a=>a.pause());}
 function stateChanged(state){
  if(disposed||layer===1)return;
  const player=players.find(p=>p.id===state.selectedId),count=state.activeIds.length;
  if(layer===4){
   drawingArchive.update(state);$('#world-name').textContent=player?player.name+' / Drawing the Football':'Drawing the Football';
   $('#world-subtitle').textContent=state.matchId?(state.exchanges?.length?state.exchanges.map(p=>`${p.from} → ${p.to}`).join('  /  ')+` · ${state.passes} ${state.passes===1?'PASS':'PASSES'}`:'PREPARING THE PASSING STUDY'):'SELECT A PLAYER · CHOOSE A MATCH FROM THE DRAWINGS BELOW';
   $('#world-player').value=player?.id||'';
   $('.layer-status').textContent=state.errors?.length?`${state.errors.length} assets could not load. Try refreshing.`:state.matchId?`${!state.ready?'Loading participants':state.paused?'Paused':'Looping'} · ${count} archive players${state.supportCount?' + '+state.supportCount+' named teammate '+(state.supportCount===1?'marker':'markers'):''} · original museum positions`:`${state.loaded}/${state.total} figures ready · choose a player and a match`;
   paused=state.paused;$('#layer-pause').textContent=paused?'Resume':'Pause';return;
  }
  $('#layer-intensity').value=String(Math.round(state.intensity*100));$('.layer-intensity output').textContent=Math.round(state.intensity*100)+'%';
  $('#world-name').textContent=player?.name||(layer===2?'A field of movement.':'A field of voices.');
  $('#world-subtitle').textContent=player?`${count} / ${players.length} ${layer===2?'PLAYERS IN MOTION':'VOICES & SKELETONS'} · NEAREST TO ${player.name.toUpperCase()}`:'SELECT A PLAYER · ADJUST INTENSITY TO EXPAND THE FIELD';
  if(player)$('#world-player').value=player.id;
  const loading=layer===2&&state.loaded<players.length?` · ${state.loaded}/${players.length} rigs ready`:'';
  const voiceState=state.voice,recordings=voiceState?.playingIds?.length||0,voiceError=voiceState?.contextError||voiceState?.errors?.[0]?.message;
  $('.layer-status').textContent=voiceError?voiceError:state.errors?.length?`Some movements could not load (${state.errors.length}). ${count} players selected.`:!state.ready?'Preparing the motion library…':!player?`Select ${layer===3?'a sound marker':'a player'} to begin.${loading}`:state.paused?'Paused. Resume to continue.':layer===3?`${recordings} recordings playing · ${voiceState?.loadingIds?.length||0} loading · ${count} selected`:`${count} players · ${Math.ceil(count/7)} local ${count>7?'scenes':'scene'}${loading}`;
  paused=state.paused;$('#layer-pause').textContent=paused?'Resume':'Pause';
 }
 function switchLayer(value){
  value=Number(value);if(disposed||value===layer||document.fullscreenElement===experience)return;
  if(layer===1)layer1PlayerId=$('#world-player').value;
  clearAudio();inner?.dispose();drawingArchive.deactivate();layer=value;paused=false;experience.dataset.layer=String(layer);
  $$('[data-museum-layer]').forEach(b=>{const active=Number(b.dataset.museumLayer)===layer;b.classList.toggle('active',active);b.setAttribute('aria-selected',String(active));});
  controls.hidden=layer===1;$('.layer-modes').hidden=layer!==2;$('.layer-intensity').hidden=layer===4;$('.drawing-library-toggle').hidden=layer!==4;placeFullscreenControls();
  $('#museum-chat').hidden=true;$('#chat-unlock').hidden=layer!==1;$('#world-enter').hidden=layer!==1;$('#world-decade').hidden=layer!==1;
  if(layer===1){
   $('.world-information p').textContent=originalInfo;$('.world-sequence small').textContent=originalHint;
   $('#world-phase').textContent='01 / PLASTER';$('#world-name').textContent='The golden world.';$('#world-subtitle').textContent='ALL FIGURES / NEUTRAL PLASTER';$('#world-enter').textContent='REVEAL THE SELECTED FIGURE →';$('#world-decade').value='all';
   $('#world-player').value=layer1PlayerId;inner=createLayer1();
  }else if(layer===4){
   $('#world-phase').textContent='LAYER 4 / DRAWING THE FOOTBALL';$('.world-sequence small').textContent='SELECT · REMEMBER · DRAW';
   $('.world-information p').textContent='One hundred historical matches become white-line drawings. Select a player, choose a match, and follow its repeating passing study. Participants retain their colour and original museum positions; the rest recede into soft silhouettes. Match facts are sourced; the circuits are spatial interpretations.';
   inner=createDrawingStage(container,players,sculptures,{onChange:stateChanged,onError});drawingArchive.reset();void drawingArchive.activate();
  }else{
   $('#world-phase').textContent=layer===2?'LAYER 2 / MOVEMENT':'LAYER 3 / VOICES';
   $('.world-sequence small').textContent=layer===2?'SELECT → EXPAND → INTERACT':'SELECT → LISTEN → TRACE';
   $('.world-information p').textContent=layer===2?'Select a player, then expand the field with intensity. Nearby players share movement scenes. Choose plaster, colour or particles; reset to return every sculpture to its original pose.':'Each marker stays at its player’s original place. Select one to hear the original recording and reveal its moving skeleton. Increase intensity to build a chorus and a precise white drawing of moving skeletons, straight traces and spatial connections. Zero stops all sound and clears the drawing.';
   $$('[data-layer-mode]').forEach(b=>{b.classList.toggle('active',b.dataset.layerMode==='plaster');b.setAttribute('aria-pressed',String(b.dataset.layerMode==='plaster'));});
   inner=createMotionStage(container,players,sculptures,{layer,onChange:stateChanged,onError:message=>{if(!disposed&&layer!==1){$('.layer-status').textContent=message;onError?.(message);}}});
  }
 }
 $$('[data-museum-layer]').forEach(button=>button.onclick=()=>switchLayer(button.dataset.museumLayer));
 $$('.museum-layer-tabs').forEach(tabs=>tabs.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const n=event.key==='Home'?1:event.key==='End'?4:(layer-1+(event.key==='ArrowRight'?1:3))%4+1;switchLayer(n);tabs.querySelector(`[data-museum-layer="${n}"]`).focus();}));
 $$('[data-layer-mode]').forEach(button=>button.onclick=()=>{inner.setMode(button.dataset.layerMode);$$('[data-layer-mode]').forEach(b=>{b.classList.toggle('active',b===button);b.setAttribute('aria-pressed',String(b===button));});});
 $('#layer-intensity').oninput=event=>inner.setIntensity(Number(event.target.value)/100);
 $('#layer-pause').onclick=()=>inner.setPaused(!paused);$('#layer-reset').onclick=()=>{inner.reset();if(layer===4)drawingArchive.reset();};
 experience.dataset.layer='1';
 return{select:id=>inner.select(id),setMode:mode=>inner.setMode(mode),setDecade:value=>inner.setDecade?.(value),reset:()=>{inner.reset();if(layer===4)drawingArchive.reset();},getLayer:()=>layer,getState:()=>inner.getState?.(),
  dispose(){disposed=true;experience.removeEventListener('fullscreenchange',placeFullscreenControls);clearAudio();inner?.dispose();drawingArchive.dispose();},switchLayer};
}

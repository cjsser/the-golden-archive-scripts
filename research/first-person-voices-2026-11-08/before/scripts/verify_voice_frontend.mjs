// Optional-voice DOM regression checks against the real public/app.js.
// Network, WebGL and audio playback are mocked; this is not an audible/browser QA claim.
// Installed usage: node scripts/verify_voice_frontend.mjs
// Staged usage: node <this-file> --project D:/codingclassfinal/ballondor --app <staged-app> --report <path>
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const args=process.argv.slice(2);
const arg=name=>args.includes(name)?args[args.indexOf(name)+1]:undefined;
const project=path.resolve(arg('--project')||fileURLToPath(new URL('../',import.meta.url)));
const reportFile=path.resolve(arg('--report')||path.join(project,'research/voice-frontend-verification.json'));
const require=createRequire(path.join(project,'package.json'));
const {Window}=await import(pathToFileURL(require.resolve('happy-dom')).href);
const read=p=>fs.readFile(path.join(project,p),'utf8');
const [archiveText,analysisText,sculptureText,htmlRaw,appRaw]=await Promise.all([
  read('data/archive.json'),read('public/analysis/index.json'),read('public/models/sculptures/index.json'),
  read('public/index.html'),arg('--app')?fs.readFile(path.resolve(arg('--app')),'utf8'):read('public/app.js')
]);
const archive=JSON.parse(archiveText),analysis=JSON.parse(analysisText),sculptures=JSON.parse(sculptureText);
const html=htmlRaw.replace(/<script[\s\S]*?<\/script>/g,'').replace(/<link[^>]*>/g,'');
const app=appRaw.replace(/^import .*?;\s*/,'');
const companion='http://127.0.0.1:8770/api/chat';
const healthURL='http://127.0.0.1:8770/api/status';
const healthy=()=>({service:'ballon-local-voice-companion-v1',ready:true,modelInstalled:true});
const generated='http://127.0.0.1:8770/media/generated-voice/0123456789abcdef0123456789abcdef.wav';
const playerId='michael-owen',otherPlayerId='stanley-matthews';
assert.ok(archive.players.find(p=>p.id===playerId)&&archive.players.find(p=>p.id===otherPlayerId));
const answer='Michael Owen won the Ballon d’Or in 2001.';
const grounded=()=>({answer,speaker:'ARCHIVE GUIDE',sources:['https://www.uefa.com/']});
const voiced=(url=generated,status='ready')=>({...grounded(),audioUrl:url,voice:{status,truncated:false}});
const tick=()=>new Promise(r=>setTimeout(r,0));
const deferred=()=>{let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j;});return{promise,resolve,reject};};
async function until(condition,label){for(let i=0;i<100;i++){if(condition())return;await new Promise(r=>setTimeout(r,5));}throw new Error('Timed out: '+label);}
const checks=[];

async function harness(){
  const w=new Window({url:'http://127.0.0.1:8765/#world',settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true}});
  const d=w.document,chatCalls=[],healthCalls=[],networkOrder=[],playCalls=[],pauseCalls=[],utterances=[],unexpected=[],deadlines=[];
  let cancelCount=0,responder=async()=>grounded(),healthResponder=async()=>healthy(),healthStatus=200;
  // Test-controlled deadline clock: the real app schedules its original 2500/150000ms
  // deadlines. Only these two timers are manually fired, avoiding a 150-second test.
  const nativeSetTimeout=w.setTimeout.bind(w),nativeClearTimeout=w.clearTimeout.bind(w);
  w.setTimeout=(callback,ms,...rest)=>{
    if(ms===2500||ms===150000){const timer={id:900000+deadlines.length,ms,callback,cleared:false,fired:false};deadlines.push(timer);return timer.id;}
    return nativeSetTimeout(callback,ms,...rest);
  };
  w.clearTimeout=id=>{const timer=deadlines.find(t=>t.id===id);if(timer)timer.cleared=true;else nativeClearTimeout(id);};
  async function abortable(result,signal){
    if(!signal)return await result;
    let rejectAbort;const abortPromise=new Promise((_,reject)=>{rejectAbort=()=>reject(new w.DOMException('The operation was aborted.','AbortError'));});
    signal.addEventListener('abort',rejectAbort,{once:true});
    if(signal.aborted)rejectAbort();
    try{return await Promise.race([result,abortPromise]);}finally{signal.removeEventListener('abort',rejectAbort);}
  }
  d.write(html);w.scrollTo=()=>{};
  w.IntersectionObserver=class{observe(el){el.classList.add('visible')}unobserve(){}disconnect(){}};
  w.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
  w.speechSynthesis={cancel(){cancelCount++;},speak(s){utterances.push(s);s.onstart?.();},getVoices(){return[];},resume(){}};
  w.HTMLMediaElement.prototype.play=function(){playCalls.push(this);this.onplaying?.();return Promise.resolve();};
  w.HTMLMediaElement.prototype.pause=function(){pauseCalls.push(this);};
  w.fetch=async(url,options={})=>{
    let value;
    if(url==='/api/archive')value=archive;
    else if(url==='/api/analysis')value=analysis;
    else if(url==='/models/sculptures/index.json')value=sculptures;
    else if(url==='/api/stage')value={ok:true};
    else if(url===healthURL){
      const call={url,method:options.method||'GET',body:options.body,signal:options.signal,cache:options.cache};
      healthCalls.push(call);networkOrder.push(url);value=await abortable(healthResponder(call),options.signal);
    }
    else if(url==='/api/chat'||url===companion){
      const call={url,method:options.method,headers:options.headers,body:JSON.parse(options.body),signal:options.signal};
      chatCalls.push(call);networkOrder.push(url);value=await abortable(responder(call),options.signal);
    }else{unexpected.push(String(url));throw new Error('Unexpected network request: '+url);}
    return {ok:url===healthURL?healthStatus>=200&&healthStatus<300:true,json:async()=>value};
  };
  const boundary=`function createTrophyView(){return{dispose(){}}}function createMuseumView(container,players,sculptures,onSelect){let selected=null;return{dispose(){},select(id){const phase=selected===id?'particles':'colour';selected=id;onSelect(players.find(p=>p.id===id),phase);},setMode(){},setDecade(){},reset(){selected=null;onSelect(null,'plaster');}}}function createReliefView(){return{dispose(){},setMode(){}}}`;
  await w.eval(`(async()=>{${boundary}\n${app}\nwindow.__voiceTest={render};})()`);
  const q=selector=>d.querySelector(selector);
  const change=(selector,checked)=>{q(selector).checked=checked;q(selector).dispatchEvent(new w.Event('change',{bubbles:true}));};
  const select=id=>{q('#world-player').value=id;q('#world-player').dispatchEvent(new w.Event('change',{bubbles:true}));};
  select(playerId);await tick();
  const h={w,d,q,chatCalls,healthCalls,networkOrder,deadlines,playCalls,pauseCalls,utterances,unexpected,change,select,
    get cancels(){return cancelCount;},
    respond(fn){responder=fn;},
    health(fn,status=200){healthResponder=fn;healthStatus=status;},
    expire(ms){const timer=deadlines.find(t=>t.ms===ms&&!t.cleared&&!t.fired);assert.ok(timer,'Active deadline of '+ms+'ms exists');timer.fired=true;timer.callback();},
    enable(){change('#chat-reconstruct',true);},
    submit(question='When did he win?'){
      q('#chat-input').value=question;
      q('#chat-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
    },
    async finish(){await until(()=>!q('#chat-send')?.disabled,'chat completion');await new Promise(r=>setTimeout(r,85));},
    async route(route){w.history.replaceState(null,'','#'+route);await w.__voiceTest.render();},
    async close(){await w.happyDOM.close();}
  };
  return h;
}

async function test(name,fn){
  let h;
  try{h=await harness();await fn(h);assert.deepEqual(h.unexpected,[],'No unmocked network access');assert.ok(h.deadlines.every(t=>t.cleared),'Completed requests clear their timeout handles');checks.push({name,passed:true});console.log('PASS '+name);}
  catch(error){checks.push({name,passed:false,error:error.message});console.error('FAIL '+name+'\n  '+error.message);}
  finally{if(h)await h.close();}
}

await test('Voice choices default off and disclosure is visible before consent',async h=>{
  assert.equal(h.q('#chat-voice').checked,false);assert.equal(h.q('#chat-reconstruct').checked,false);
  assert.match(h.q('.voice-disclosure').textContent,/AI-generated speech, not an original recording or statement/);
  assert.match(h.q('.voice-disclosure').textContent,/resemblance is unverified/);
});
await test('Text-only chat never requests companion synthesis or audio playback',async h=>{
  h.submit();await h.finish();assert.deepEqual(h.chatCalls.map(c=>c.url),['/api/chat']);
  assert.equal(h.healthCalls.length,0);
  assert.equal(h.playCalls.length,0);assert.equal(h.utterances.length,0);assert.equal(h.q('#chat-log audio'),null);
  assert.ok(h.q('#chat-log').textContent.includes(answer));
});
await test('Ordinary read-aloud uses grounded guide and device speech only',async h=>{
  h.change('#chat-voice',true);h.submit();await h.finish();
  assert.deepEqual(h.chatCalls.map(c=>c.url),['/api/chat']);assert.equal(h.playCalls.length,0);
  assert.equal(h.healthCalls.length,0);
  assert.equal(h.utterances.length,1);assert.equal(h.utterances[0].text,answer);assert.equal(h.utterances[0].lang,'en-GB');
});
await test('Reconstruction opt-in enables read-aloud without sending a request by itself',async h=>{
  h.enable();await tick();assert.equal(h.q('#chat-voice').checked,true);assert.equal(h.chatCalls.length,0);assert.equal(h.healthCalls.length,0);
});
await test('Turning read-aloud off before submit prevents synthesis',async h=>{
  h.enable();h.change('#chat-voice',false);h.submit();await h.finish();
  assert.deepEqual(h.chatCalls.map(c=>c.url),['/api/chat']);assert.equal(h.playCalls.length+h.utterances.length,0);
  assert.equal(h.healthCalls.length,0);
});
await test('Companion POST carries only selected playerId and trimmed exact question',async h=>{
  h.enable();h.respond(async()=>voiced());h.submit('  What about 2001 & Liverpool?  ');await h.finish();
  assert.equal(h.chatCalls.length,1);const call=h.chatCalls[0];assert.equal(call.url,companion);assert.equal(call.method,'POST');
  assert.deepEqual(JSON.parse(JSON.stringify(call.headers)),{'Content-Type':'application/json'});
  assert.deepEqual(call.body,{playerId,question:'What about 2001 & Liverpool?'});
  assert.deepEqual(h.networkOrder,[healthURL,companion]);assert.equal(h.healthCalls[0].method,'GET');assert.equal(h.healthCalls[0].body,undefined);
  assert.equal(h.healthCalls[0].cache,'no-store');assert.ok(h.healthCalls[0].signal);assert.ok(call.signal);
  assert.deepEqual(h.deadlines.map(t=>t.ms),[2500,150000]);
});
await test('Valid reconstructed reply has permanent disclosure and one audio playback',async h=>{
  h.enable();h.respond(async()=>voiced());h.submit();await h.finish();
  const block=h.q('#chat-log .generated-voice');assert.ok(block);assert.match(block.textContent,/AI-GENERATED VOICE RECONSTRUCTION/);
  assert.match(block.textContent,/Not an original recording or statement/);assert.match(block.textContent,/Voice resemblance is unverified/);
  assert.equal(block.querySelector('audio').src,generated);assert.equal(block.querySelector('audio').hidden,true);assert.ok(h.q('.answer-listen'));
  assert.equal(h.playCalls.length,1);assert.equal(h.utterances.length,0);
});
await test('Truncated reconstructed speech keeps full text and marks the spoken excerpt',async h=>{
  h.enable();h.respond(async()=>({...voiced(),voice:{status:'ready',truncated:true}}));h.submit();await h.finish();
  assert.ok(h.q('#chat-log').textContent.includes(answer));assert.match(h.q('.generated-voice').textContent,/Spoken excerpt; the full answer appears above/);
});
const invalidURLs={
  'external origin':'https://example.com/media/generated-voice/0123456789abcdef0123456789abcdef.wav',
  'wrong companion port':generated.replace(':8770',':8765'),
  'path traversal':'http://127.0.0.1:8770/media/generated-voice/../private.wav',
  'query suffix':generated+'?file=private',
  'wrong file extension':generated.replace('.wav','.mp3'),
  'inline audio':'data:audio/wav;base64,UklGRg=='
};
for(const [name,url] of Object.entries(invalidURLs))await test('Reject generated audio URL with '+name,async h=>{
  h.enable();h.respond(async()=>voiced(url));h.submit();await h.finish();
  assert.equal(h.q('#chat-log audio'),null);assert.equal(h.playCalls.length,0);
  assert.equal(h.utterances.length,1);assert.equal(h.utterances[0].text,answer);
  assert.ok(h.q('#chat-log').textContent.includes(answer));
});
await test('A valid URL without ready status cannot play generated audio',async h=>{
  h.enable();h.respond(async()=>voiced(generated,'unavailable'));h.submit();await h.finish();
  assert.equal(h.q('#chat-log audio'),null);assert.equal(h.playCalls.length,0);assert.equal(h.utterances.length,1);
});
await test('Companion network failure refetches identical grounded question and preserves text',async h=>{
  h.enable();h.respond(async c=>{if(c.url===companion)throw new Error('Companion offline');return grounded();});
  h.submit('Which year?');await h.finish();assert.deepEqual(h.chatCalls.map(c=>c.url),[companion,'/api/chat']);
  assert.deepEqual(h.chatCalls[0].body,h.chatCalls[1].body);assert.ok(h.q('#chat-log').textContent.includes(answer));
  assert.match(h.q('#chat-log .voice-disclosure').textContent,/Reconstructed voice is unavailable/);
  assert.equal(h.playCalls.length,0);assert.equal(h.utterances.length,1);assert.equal(h.q('#chat-send').disabled,false);
});
await test('Missing usable reference keeps grounded answer and ordinary guide voice',async h=>{
  h.enable();h.respond(async()=>({...grounded(),voice:{status:'unavailable',reason:'No usable original recording for this player.'}}));
  h.submit();await h.finish();assert.equal(h.chatCalls.length,1);assert.ok(h.q('#chat-log').textContent.includes(answer));
  assert.match(h.q('#chat-log .voice-disclosure').textContent,/No usable original recording/);
  assert.equal(h.playCalls.length,0);assert.equal(h.utterances.length,1);
});
await test('Changing route pauses active reconstructed audio and cancels device speech',async h=>{
  h.enable();h.respond(async()=>voiced());h.submit();await h.finish();const audio=h.playCalls[0],before=h.pauseCalls.length,cancels=h.cancels;
  await h.route('story');assert.ok(h.pauseCalls.slice(before).includes(audio));assert.ok(h.cancels>cancels);
});
await test('Changing player pauses active reconstructed audio and cancels device speech',async h=>{
  h.enable();h.respond(async()=>voiced());h.submit();await h.finish();const audio=h.playCalls[0],before=h.pauseCalls.length,cancels=h.cancels;
  h.select(otherPlayerId);assert.ok(h.pauseCalls.slice(before).includes(audio));assert.ok(h.cancels>cancels);
});
await test('Pending reply cannot play or render after leaving the world route',async h=>{
  const pending=deferred();h.enable();h.respond(()=>pending.promise);h.submit();await until(()=>h.chatCalls.length===1,'pending companion call');
  await h.route('story');pending.resolve(voiced());await tick();await tick();
  assert.equal(h.playCalls.length+h.utterances.length,0);assert.equal(h.q('#chat-log'),null);
});
await test('Pending reply cannot autoplay after changing selected player',async h=>{
  const pending=deferred();h.enable();h.respond(()=>pending.promise);h.submit();await until(()=>h.chatCalls.length===1,'pending companion call');
  h.select(otherPlayerId);pending.resolve(voiced());await h.finish();assert.equal(h.playCalls.length+h.utterances.length,0);
  assert.equal(h.q('#chat-name').textContent,archive.players.find(p=>p.id===otherPlayerId).name);
  assert.ok(!h.q('#chat-log').textContent.includes(answer),'A stale reply is not inserted into another player conversation');
});
await test('A new reconstructed answer stops the previous generated clip before playing',async h=>{
  h.enable();h.respond(async()=>voiced());h.submit();await h.finish();const first=h.playCalls[0],before=h.pauseCalls.length;
  h.submit('Another question');await h.finish();assert.equal(h.playCalls.length,2);assert.ok(h.pauseCalls.slice(before).includes(first));
});
await test('Playback permission rejection retains text, controls and mandatory disclosure',async h=>{
  h.w.HTMLMediaElement.prototype.play=function(){h.playCalls.push(this);return Promise.reject(new Error('Autoplay blocked'));};
  h.enable();h.respond(async()=>voiced());h.submit();await h.finish();assert.ok(h.q('#chat-log').textContent.includes(answer));
  assert.ok(h.q('.answer-listen'));assert.equal(h.q('.answer-voice-controls').dataset.state,'error');assert.match(h.q('.generated-voice').textContent,/Not an original recording/);
  assert.equal(h.q('#chat-send').disabled,false);
});
// Consent may be withdrawn after the request starts. These checks intentionally expose
// a regression if only submission-time booleans govern eventual/current playback.
await test('Revoking read-aloud while a reconstructed reply is pending prevents autoplay',async h=>{
  const pending=deferred();h.enable();h.respond(()=>pending.promise);h.submit();await until(()=>h.chatCalls.length===1,'pending companion call');
  h.change('#chat-voice',false);pending.resolve(voiced());await h.finish();
  assert.equal(h.playCalls.length+h.utterances.length,0,'No automatic speech after read-aloud consent is withdrawn');
  assert.ok(h.q('#chat-log').textContent.includes(answer),'Grounded text should remain available');
});
await test('Revoking read-aloud pauses an already playing reconstructed answer',async h=>{
  h.enable();h.respond(async()=>voiced());h.submit();await h.finish();const audio=h.playCalls[0],before=h.pauseCalls.length,cancels=h.cancels;
  h.change('#chat-voice',false);await tick();assert.ok(h.pauseCalls.slice(before).includes(audio),'Read-aloud off should stop active generated audio');
  assert.ok(h.cancels>cancels,'Read-aloud off should cancel device speech as well');
});

async function assertHealthFallback(h){
  h.enable();h.submit('Which year?');await h.finish();
  assert.deepEqual(h.networkOrder,[healthURL,'/api/chat'],'Unhealthy service must not receive a synthesis POST');
  assert.deepEqual(h.chatCalls[0].body,{playerId,question:'Which year?'});
  assert.ok(h.q('#chat-log').textContent.includes(answer));
  assert.match(h.q('#chat-log .voice-disclosure').textContent,/Reconstructed voice is unavailable/);
  assert.equal(h.playCalls.length,0);assert.equal(h.utterances.length,1);
  assert.equal(h.q('#chat-send').disabled,false);assert.equal(h.q('#chat-send').textContent,'SEND ↗');
}
await test('Failed health connection immediately falls back without synthesis POST',async h=>{
  h.health(async()=>{throw new Error('Connection refused');});await assertHealthFallback(h);
});
await test('Health HTTP failure falls back even if response fields claim readiness',async h=>{
  h.health(async()=>healthy(),503);await assertHealthFallback(h);
});
await test('Wrong companion identity is rejected before any synthesis POST',async h=>{
  h.health(async()=>({...healthy(),service:'some-other-local-service'}));await assertHealthFallback(h);
});
await test('Companion ready must be boolean true before synthesis',async h=>{
  h.health(async()=>({...healthy(),ready:'true'}));await assertHealthFallback(h);
});
await test('Missing model readiness prevents synthesis and retains grounded reply',async h=>{
  h.health(async()=>({...healthy(),modelInstalled:false}));await assertHealthFallback(h);
});
await test('Health deadline aborts the request at 2500ms and restores working text chat',async h=>{
  const pending=deferred();h.health(()=>pending.promise);h.enable();h.submit();
  await until(()=>h.healthCalls.length===1,'pending health request');assert.equal(h.q('#chat-send').textContent,'CHECKING VOICE…');
  assert.equal(h.chatCalls.length,0);h.expire(2500);await h.finish();
  assert.equal(h.healthCalls[0].signal.aborted,true);assert.deepEqual(h.chatCalls.map(c=>c.url),['/api/chat']);
  assert.match(h.q('#chat-log .voice-disclosure').textContent,/Reconstructed voice timed out/);
  assert.ok(h.q('#chat-log').textContent.includes(answer));assert.equal(h.utterances.length,1);assert.equal(h.playCalls.length,0);
});
await test('Synthesis deadline aborts at 150000ms and retains the grounded fallback',async h=>{
  const pending=deferred();h.respond(c=>c.url===companion?pending.promise:grounded());h.enable();h.submit();
  await until(()=>h.chatCalls.length===1,'pending synthesis');assert.equal(h.q('#chat-send').textContent,'CREATING VOICE…');
  h.expire(150000);await h.finish();assert.equal(h.chatCalls[0].signal.aborted,true);
  assert.deepEqual(h.networkOrder,[healthURL,companion,'/api/chat']);assert.deepEqual(h.chatCalls[0].body,h.chatCalls[1].body);
  assert.match(h.q('#chat-log .voice-disclosure').textContent,/Reconstructed voice timed out/);
  assert.ok(h.q('#chat-log').textContent.includes(answer));assert.equal(h.utterances.length,1);assert.equal(h.playCalls.length,0);
});
await test('Revoking speech during the health probe prevents the synthesis POST',async h=>{
  const pending=deferred();h.health(()=>pending.promise);h.enable();h.submit();await until(()=>h.healthCalls.length===1,'pending health request');
  h.change('#chat-voice',false);pending.resolve(healthy());await h.finish();
  assert.deepEqual(h.chatCalls.map(c=>c.url),['/api/chat']);assert.equal(h.playCalls.length+h.utterances.length,0);
  assert.ok(h.q('#chat-log').textContent.includes(answer));
});
await test('Leaving the world during health probe prevents synthesis and stale rendering',async h=>{
  const pending=deferred();h.health(()=>pending.promise);h.enable();h.submit();await until(()=>h.healthCalls.length===1,'pending health request');
  await h.route('story');pending.resolve(healthy());await tick();await tick();await tick();
  assert.equal(h.chatCalls.length,0);assert.equal(h.playCalls.length+h.utterances.length,0);assert.equal(h.q('#chat-log'),null);
});
await test('Changing player during health probe prevents synthesis for previous player',async h=>{
  const pending=deferred();h.health(()=>pending.promise);h.enable();h.submit();await until(()=>h.healthCalls.length===1,'pending health request');
  h.select(otherPlayerId);pending.resolve(healthy());await h.finish();
  assert.deepEqual(h.chatCalls.map(c=>c.url),[]);assert.equal(h.playCalls.length+h.utterances.length,0);
  assert.equal(h.q('#chat-name').textContent,archive.players.find(p=>p.id===otherPlayerId).name);
});

await test('Every suggested answer has a ready speaker control without enabling automatic speech',async h=>{
 const suggestions=[...h.d.querySelectorAll('[data-question]')];assert.equal(suggestions.length,4);
 for(const button of suggestions){button.click();await h.finish();}
 assert.equal(h.d.querySelectorAll('.answer-listen').length,4);
 assert.ok([...h.d.querySelectorAll('.answer-voice-status')].every(s=>s.textContent.includes('Ready')));
 assert.equal(h.utterances.length+h.playCalls.length,0);
});
await test('Manual speaker playback reads the answer and repeated click restarts its full text',async h=>{
 h.submit();await h.finish();const button=h.q('.answer-listen');button.click();
 await until(()=>h.utterances.length===1,'manual speech');const first=h.utterances[0],staleEnd=first.onend,before=h.cancels;
 assert.equal(first.text,answer);assert.equal(h.q('.answer-voice-controls').dataset.state,'playing');
 button.click();await until(()=>h.utterances.length===2,'restarted speech');
 assert.ok(h.cancels>before);assert.equal(h.utterances[1].text,answer);assert.notEqual(h.utterances[1],first);
 staleEnd();assert.equal(h.q('.answer-voice-controls').dataset.state,'playing');
 h.utterances[1].onend();assert.match(button.textContent,/Replay/);assert.match(h.q('.answer-voice-status').textContent,/Finished/);
});
await test('Rapid speaker clicks leave only the newest playback request queued',async h=>{
 h.submit();await h.finish();const button=h.q('.answer-listen');button.click();button.click();button.click();
 await until(()=>h.utterances.length===1,'debounced restart');await new Promise(r=>setTimeout(r,90));assert.equal(h.utterances.length,1);
 h.q('.answer-stop').click();assert.equal(h.q('.answer-stop').hidden,true);assert.match(h.q('.answer-voice-status').textContent,/Stopped/);
});
await test('Each historical answer keeps its own text and only one answer can speak',async h=>{
 h.respond(async c=>({...grounded(),answer:'Answer for '+c.body.question}));h.submit('First question');await h.finish();h.submit('Second question');await h.finish();
 const buttons=[...h.d.querySelectorAll('.answer-listen')];buttons[1].click();await until(()=>h.utterances.length===1,'second answer');
 assert.equal(h.utterances[0].text,'Answer for Second question');buttons[0].click();await until(()=>h.utterances.length===2,'first answer replay');
 assert.equal(h.utterances[1].text,'Answer for First question');assert.match(buttons[1].parentElement.textContent,/Stopped/);
});
await test('Speaker button restarts a generated clip at zero without another synthesis request',async h=>{
 h.enable();h.respond(async()=>voiced());h.submit();await h.finish();const audio=h.q('#chat-log audio'),requests=h.chatCalls.length;
 audio.currentTime=12;h.q('.answer-listen').click();assert.equal(audio.currentTime,0);assert.equal(h.playCalls.length,2);assert.equal(h.chatCalls.length,requests);
 assert.equal(h.q('.answer-voice-controls').dataset.state,'playing');
});
await test('Speech failures show a retry state and a new click can recover',async h=>{
 h.submit();await h.finish();h.q('.answer-listen').click();await until(()=>h.utterances.length===1,'first speech');
 h.utterances[0].onerror({error:'audio-busy'});assert.equal(h.q('.answer-voice-controls').dataset.state,'error');assert.match(h.q('.answer-voice-status').textContent,/retry/);
 h.q('.answer-listen').click();await until(()=>h.utterances.length===2,'retried speech');assert.equal(h.q('.answer-voice-controls').dataset.state,'playing');
});
await test('Missing speech API gives an explicit status instead of claiming audio is playing',async h=>{
 h.submit();await h.finish();h.w.SpeechSynthesisUtterance=null;h.q('.answer-listen').click();
 assert.equal(h.q('.answer-voice-controls').dataset.state,'error');assert.match(h.q('.answer-voice-status').textContent,/unavailable/);assert.equal(h.utterances.length,0);
});
await test('An external speech interruption clears the playing state',async h=>{
 h.submit();await h.finish();h.q('.answer-listen').click();await until(()=>h.utterances.length===1,'speech before interruption');
 h.utterances[0].onerror({error:'interrupted'});assert.equal(h.q('.answer-voice-controls').dataset.state,'error');assert.match(h.q('.answer-voice-status').textContent,/interrupted/);
});
await test('A silent speech startup times out clearly and ignores a late start callback',async h=>{
 h.submit();await h.finish();let deadline;const schedule=h.w.setTimeout;
 h.w.setTimeout=(fn,ms,...args)=>{if(ms===8000)deadline=fn;return schedule(fn,ms,...args);};
 h.w.speechSynthesis.speak=s=>h.utterances.push(s);h.q('.answer-listen').click();await until(()=>h.utterances.length===1,'pending speech');
 assert.equal(h.q('.answer-voice-controls').dataset.state,'starting');const lateStart=h.utterances[0].onstart;deadline();lateStart();
 assert.equal(h.q('.answer-voice-controls').dataset.state,'error');assert.match(h.q('.answer-voice-status').textContent,/did not start/);
});
await test('Leaving the player before delayed manual playback prevents speech from starting',async h=>{
 h.submit();await h.finish();h.q('.answer-listen').click();h.select(otherPlayerId);await new Promise(r=>setTimeout(r,90));
 assert.equal(h.utterances.length,0);assert.equal(h.q('.answer-listen'),null);
});

const failures=checks.filter(c=>!c.passed);
const report={createdAt:new Date().toISOString(),project,appFile:arg('--app')?path.resolve(arg('--app')):path.join(project,'public/app.js'),appSha256:createHash('sha256').update(appRaw).digest('hex'),
  scope:'Actual app DOM event handlers; mocked network, WebGL, browser audio and speech synthesis. No production mutation or audio quality claim.',
  total:checks.length,passed:checks.length-failures.length,failed:failures.length,checks};
await fs.mkdir(path.dirname(reportFile),{recursive:true});await fs.writeFile(reportFile,JSON.stringify(report,null,2)+'\n');
console.log(`${report.passed}/${report.total} passed; report: ${reportFile}`);process.exitCode=failures.length?1:0;

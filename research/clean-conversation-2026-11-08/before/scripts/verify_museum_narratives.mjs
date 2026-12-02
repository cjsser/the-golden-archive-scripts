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
const reportFile=path.resolve(arg('--report')||path.join(project,'research/first-person-voices-2026-11-08/frontend-verification.json'));
const require=createRequire(path.join(project,'package.json'));
const {Window}=await import(pathToFileURL(require.resolve('happy-dom')).href);
const read=p=>fs.readFile(path.join(project,p),'utf8');
const [archiveText,analysisText,sculptureText,htmlRaw,appRaw]=await Promise.all([
  read('data/archive.json'),read('public/analysis/index.json'),read('public/models/sculptures/index.json'),
  read('public/index.html'),arg('--app')?fs.readFile(path.resolve(arg('--app')),'utf8'):read('public/app.js')
]);
const narratives=JSON.parse(await read('public/data/museum-narratives.json'));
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
    else if(url==='/data/museum-narratives.json')value=narratives;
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


await test('Reconstructed voice is selected; automatic playback stays off',async h=>{
 assert.equal(h.q('#chat-reconstruct').checked,true);assert.equal(h.q('#chat-voice').checked,false);
 assert.match(h.q('.voice-disclosure').textContent,/AI voice reconstructed/);
 assert.match(h.q('.voice-disclosure').textContent,/Not an original statement/);
});
await test('Four topics for all48 players use first-person researched answers and matching clips',async h=>{
 const prompts={journey:'Tell me about your winning journey',clubs:'Which clubs did you represent?',earlyLife:'Tell me about your childhood',technique:'Describe your football technique'};
 for(const p of archive.players){h.select(p.id);for(const [topic,question] of Object.entries(prompts)){
  h.submit(question);await h.finish();const entry=h.q('#chat-log').lastElementChild,record=narratives.players[p.id].topics[topic];
  assert.equal(entry.querySelector('.first-person-answer').textContent,record.answer);
  assert.match(record.answer,/\b(I|my|My)\b/);assert.equal(entry.querySelector('audio').getAttribute('src'),record.voice.url);
  assert.equal(entry.querySelectorAll('.answer-sources a').length,record.sources.length);
 }}
 assert.equal(h.playCalls.length,0);assert.equal(h.utterances.length,0);assert.equal(h.chatCalls.length,0);assert.equal(h.healthCalls.length,0);
});
await test('Sivori goalkeeper question resolves his own forward technique record',async h=>{
 h.select('omar-sivori');h.submit('Were you a goalkeeper?');await h.finish();
 const text=h.q('#chat-log').lastElementChild.querySelector('.first-person-answer').textContent;
 assert.match(text,/forward|attacker|inside.left/i);assert.doesNotMatch(text,/I (?:was|played as) (?:a |the )?goalkeeper/i);
});
await test('Speaker plays stored reconstructed audio; repeated click restarts at zero',async h=>{
 h.submit();await h.finish();const button=h.q('.answer-listen'),audio=h.q('#chat-log audio');button.click();await tick();
 assert.equal(h.playCalls.length,1);assert.equal(h.utterances.length,0);assert.equal(h.q('.answer-voice-controls').dataset.state,'playing');
 audio.currentTime=17;button.click();await tick();assert.equal(h.playCalls.length,2);assert.equal(audio.currentTime,0);
 assert.equal(h.chatCalls.length,0);assert.equal(h.healthCalls.length,0);
});
await test('Stop and ended events update the visible controls',async h=>{
 h.submit();await h.finish();h.q('.answer-listen').click();h.q('.answer-stop').click();assert.equal(h.q('.answer-stop').hidden,true);
 h.q('.answer-listen').click();h.q('#chat-log audio').onended();assert.equal(h.q('.answer-listen span').textContent,'Replay');
});
await test('Audio errors expose a retry instead of silently substituting another voice',async h=>{
 h.submit();await h.finish();h.q('.answer-listen').click();h.q('#chat-log audio').onerror();
 assert.equal(h.q('.answer-voice-controls').dataset.state,'error');assert.equal(h.q('.answer-listen span').textContent,'Try again');assert.equal(h.utterances.length,0);
});
await test('Auto-read plays only after an answer is selected',async h=>{
 h.change('#chat-voice',true);assert.equal(h.playCalls.length,0);h.submit();await h.finish();assert.equal(h.playCalls.length,1);
 h.change('#chat-voice',false);assert.ok(h.pauseCalls.includes(h.playCalls[0]));assert.equal(h.q('#chat-reconstruct').checked,true);
});
await test('Standard narrator is an explicit alternative and retains replay behavior',async h=>{
 h.change('#chat-reconstruct',false);assert.match(h.q('.voice-disclosure').textContent,/Standard browser narrator/);
 h.submit();await h.finish();h.q('.answer-listen').click();await new Promise(r=>setTimeout(r,85));assert.equal(h.utterances.length,1);assert.equal(h.playCalls.length,0);
 assert.equal(h.utterances[0].text,narratives.players[playerId].topics.journey.answer);
});
await test('Original recording and reconstructed narration do not overlap',async h=>{
 h.submit();await h.finish();h.q('.answer-listen').click();const audio=h.q('#chat-log audio');
 h.q('#chat-original audio').dispatchEvent(new h.w.Event('play'));
 assert.ok(h.pauseCalls.includes(audio));assert.equal(h.q('.answer-voice-controls').dataset.state,'ready');
 assert.match(h.q('.answer-voice-status').textContent,/original recording plays/);
});
await test('Selecting another player stops and clears the old narration',async h=>{
 h.submit();await h.finish();h.q('.answer-listen').click();const audio=h.q('#chat-log audio');h.select(otherPlayerId);
 assert.ok(h.pauseCalls.includes(audio));assert.equal(h.q('#chat-log audio'),null);assert.equal(h.q('.answer-listen'),null);
});
await test('Leaving museum stops the active audio and clears handlers',async h=>{
 h.submit();await h.finish();h.q('.answer-listen').click();const audio=h.q('#chat-log audio');await h.route('story');
 assert.ok(h.pauseCalls.includes(audio));assert.equal(audio.onplaying,null);assert.equal(audio.onended,null);
});
await test('Unsupported questions are openly labelled with the researched scope',async h=>{
 h.submit('What is your opinion of cryptocurrency?');await h.finish();assert.match(h.q('.story-scope-note').textContent,/outside the four researched topics/);
 assert.equal(h.q('.first-person-answer').textContent,narratives.players[playerId].topics.journey.answer);
});
const report={passed:checks.filter(x=>x.passed).length,total:checks.length,checks,notes:'Real app DOM; network, WebGL and audio playback mocked. All192 topic/player pairs verified. Audible similarity is not asserted.'};
await fs.mkdir(path.dirname(reportFile),{recursive:true});await fs.writeFile(reportFile,JSON.stringify(report,null,2));
console.log(JSON.stringify({passed:report.passed,total:report.total,reportFile}));if(report.passed!==report.total)process.exitCode=1;

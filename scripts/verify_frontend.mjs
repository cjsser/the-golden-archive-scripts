// DOM regression checks. WebGL is replaced by a test boundary, not claimed as browser QA.
import fs from 'node:fs/promises';
import {Window} from 'happy-dom';
import assert from 'node:assert/strict';
const root=new URL('../',import.meta.url),read=path=>fs.readFile(new URL(path,root),'utf8');
const archive=JSON.parse(await read('data/archive.json')),analysis=JSON.parse(await read('public/analysis/index.json'));
const awaitNightCss=await read('public/night.css');
const sculptures=JSON.parse(await read('public/models/sculptures/index.json'));
const eligiblePitch=archive.players.flatMap(p=>p.images).filter(a=>['club','club_year','action','playing_action'].includes(a.kind));
const eligibleAwards=archive.players.flatMap(p=>p.images).filter(a=>['award','award_moment','award_reference'].includes(a.kind));
const html=(await read('public/index.html')).replace(/<script[\s\S]*?<\/script>/g,'').replace(/<link[^>]*>/g,'');
const source=(await read('public/app.js')).replace(/^import .*?;\s*/,'');
const window=new Window({url:'http://127.0.0.1:8765',settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true}}),doc=window.document;
doc.write(html);window.scrollTo=()=>{};const checks=[];
window.IntersectionObserver=class{observe(el){el.classList.add('visible')}unobserve(){}disconnect(){}};
window.speechSynthesis={cancel(){},speak(){}};
window.fetch=async(path,options)=>{
 let value;
 if(path==='/api/archive')value=archive;
 else if(path==='/api/analysis')value=analysis;
 else if(path==='/models/sculptures/index.json')value=sculptures;
 else if(path==='/api/status')value={players:48,awards:70,images:archive.players.reduce((n,p)=>n+p.images.length,0),videos:0,audio:0,analysis:Object.keys(analysis.items).length};
 else if(path.startsWith('/api/search'))value={players:archive.players.filter(p=>p.id==='lionel-messi'),method:'metadata'};
 else if(path==='/api/chat')value={answer:'Lionel Messi won the Ballon d’Or eight times.',speaker:'Archive guide · not the player speaking',sources:archive.meta.sources};
 else if(path==='/api/stage')value=JSON.parse(options.body);
 else throw new Error('Unexpected API '+path);
 return {ok:true,json:async()=>value};
};
const boundary=`function createTrophyView(){return{dispose(){}}}function createMuseumView(){return{dispose(){},select(){},setMode(){},setDecade(){},reset(){}}}function createReliefView(){return{dispose(){},setMode(){}}}`;
await window.eval(`(async()=>{${boundary}\n${source}\nwindow.__test={render,openPlayer,openAbout,openImport};})()`);
function check(name,fn){fn();checks.push({name,passed:true});console.log('PASS '+name)}
check('Home with seven navigable chapters',()=>assert.equal(doc.querySelectorAll('.chapter-grid .chapter').length,7));
check('Home features four real player records',()=>assert.equal(doc.querySelectorAll('.featured-grid .record').length,4));
for(const route of ['story','moments','pitch','film','sound','models','world']){
 window.history.replaceState(null,'','#'+route);await new Promise(r=>setTimeout(r,25));await window.__test.render();
 check('Route renders: '+route,()=>assert.ok(doc.querySelector('#main h1, #main h2')));
 check('English-only visible text: '+route,()=>assert.ok(!/[\u4e00-\u9fff]/.test(doc.querySelector('#main').textContent)));
 if(route==='moments'){
  check('All moment cards show actual trophy photographs',()=>assert.equal(doc.querySelectorAll('#archive-grid .record').length,eligibleAwards.length));
  const input=doc.querySelector('#archive-query');input.value='Messi';input.dispatchEvent(new window.Event('input'));
  check('Archive name filter',()=>assert.equal(doc.querySelectorAll('#archive-grid .record').length,archive.players.find(p=>p.id==='lionel-messi').images.filter(a=>eligibleAwards.includes(a)).length));
  input.value='';input.dispatchEvent(new window.Event('input'));
  doc.querySelector('[data-kind="ceremony"]').click();
  check('Award filter excludes portraits',()=>assert.equal(doc.querySelectorAll('#archive-grid .record').length,archive.players.flatMap(p=>p.images).filter(a=>a.kind==='award'||a.kind==='award_moment').length));
 }
 if(route==='pitch'){doc.querySelector('[data-kind="club"]').click();check('Award-year filter excludes undated and other-year actions',()=>assert.equal(doc.querySelectorAll('#archive-grid .record').length,archive.players.flatMap(p=>p.images.filter(a=>eligiblePitch.includes(a)&&(a.awardYearMatch===true||(a.awardYearMatch!==false&&p.years.includes(Number(a.year)))))).length));doc.querySelector('[data-kind="all"]').click();}
 if(route==='pitch'){const select=doc.querySelector('#archive-detection');select.value='sports ball';select.dispatchEvent(new window.Event('change'));const expected=eligiblePitch.filter(a=>analysis.items[a.id]?.detections?.some(d=>d.label==='sports ball'&&d.confidence>=.25)).length;check('Model-label filtering uses genuine detections',()=>assert.equal(doc.querySelectorAll('#archive-grid .record').length,expected));}
 if(route==='pitch'){const select=doc.querySelector('#archive-detection');select.value='all';select.dispatchEvent(new window.Event('change'));doc.querySelector('[data-kind="analyzed"]').click();check('Analysed filter stays within real playing photographs',()=>assert.equal(doc.querySelectorAll('#archive-grid .record').length,eligiblePitch.filter(a=>analysis.items[a.id]).length));}
 if(route==='sound'){
  const recordings=archive.players.flatMap(p=>(p.audio||[]).map(a=>({...a,player:p}))).sort((a,b)=>a.player.years[0]-b.player.years[0]);
  check('Every local recording is selectable',()=>assert.equal(doc.querySelectorAll('[data-sound-index]').length,recordings.length));
  check('Every voice card selects its own player and audio file',()=>{for(const [index,card] of [...doc.querySelectorAll('[data-sound-index]')].entries()){card.click();assert.ok(doc.querySelector('#sound-player audio').src.endsWith(recordings[index].url));assert.equal(doc.querySelector('#sound-player h3').textContent,recordings[index].player.name);}});
  const query=doc.querySelector('#voice-query'),language=doc.querySelector('#voice-language');
  query.value=recordings.at(-1).player.name;query.dispatchEvent(new window.Event('input'));
  check('Voice search finds the intended player',()=>assert.ok([...doc.querySelectorAll('.voice-card')].every(card=>card.textContent.includes(recordings.at(-1).player.name))&&doc.querySelectorAll('.voice-card').length>0));
  doc.querySelector('.voice-card').click();
  check('Filtered voice selection preserves the correct media file',()=>assert.ok(doc.querySelector('#sound-player audio').src.endsWith(recordings.at(-1).url)));
  check('Voice panel distinguishes recording, award and source timing',()=>assert.ok(doc.querySelector('.voice-provenance').textContent.includes('Recording')&&doc.querySelector('.voice-provenance').textContent.includes('Ballon d’Or')&&doc.querySelector('.voice-provenance').textContent.includes('Source excerpt')));
  doc.querySelector('#voice-clear').click();language.value='English';language.dispatchEvent(new window.Event('change'));
  check('Voice language filter uses the recording language',()=>assert.equal(doc.querySelectorAll('.voice-card').length,recordings.filter(a=>a.language==='English').length));
  query.value='definitely-not-a-player-voice';query.dispatchEvent(new window.Event('input'));
  check('Voice empty search state is explicit and retains selected audio',()=>assert.ok(doc.querySelector('.voice-empty')&&doc.querySelector('#sound-player audio')));
  doc.querySelector('#voice-clear').click();
  check('Clearing voice filters restores every recording',()=>assert.equal(doc.querySelectorAll('.voice-card').length,recordings.length));
 }
 if(route==='film'){
  const films=archive.players.flatMap(p=>(p.videos||[]).map(a=>({...a,player:p}))).sort((a,b)=>a.player.years[0]-b.player.years[0]||a.player.name.localeCompare(b.player.name));
  check('Every local film is selectable',()=>assert.equal(doc.querySelectorAll('[data-film]').length,films.length));
  check('Every video row opens the correct player and local file',()=>{for(const [i,b] of [...doc.querySelectorAll('[data-film]')].entries()){b.click();assert.ok(doc.querySelector('#film-stage video').src.endsWith(films[i].url));assert.equal(doc.querySelector('#film-title').textContent,films[i].title);assert.equal(b.getAttribute('aria-pressed'),'true');}});
  const query=doc.querySelector('#film-query'),decade=doc.querySelector('#film-decade');
  query.value=films.at(-1).player.name;query.dispatchEvent(new window.Event('input'));
  check('Video name search keeps the intended player',()=>assert.equal(doc.querySelectorAll('[data-film]').length,films.filter(a=>a.player.name===films.at(-1).player.name).length));
  doc.querySelector('[data-film]').click();
  check('Filtered video selection retains its original asset mapping',()=>assert.ok(doc.querySelector('#film-stage video').src.endsWith(films.at(-1).url)));
  check('Footage and award dates are separately labelled',()=>assert.ok(doc.querySelector('.film-provenance').textContent.includes('Footage')&&doc.querySelector('.film-provenance').textContent.includes('Ballon d’Or')));
  check('Videos do not autoplay',()=>assert.ok(!doc.querySelector('#film-stage video').autoplay));
  doc.querySelector('#film-clear').click();decade.value='1990';decade.dispatchEvent(new window.Event('change'));
  check('Video decade filter uses first award year',()=>assert.equal(doc.querySelectorAll('[data-film]').length,films.filter(a=>Math.floor(a.player.years[0]/10)===199).length));
  query.value='not-a-player-video-xyz';query.dispatchEvent(new window.Event('input'));
  check('Video empty search keeps selected video accessible',()=>assert.ok(doc.querySelector('.film-empty')&&doc.querySelector('#film-stage video')));
  doc.querySelector('#film-clear').click();
  check('Clear restores the complete video collection',()=>assert.equal(doc.querySelectorAll('[data-film]').length,films.length));
 }

 if(route==='models')check('Every completed action sculpture is selectable',()=>assert.equal(doc.querySelectorAll('[data-model]').length,Object.keys(sculptures.items).length));
 if(route==='world'){
  check('All 48 museum figures selectable',()=>assert.equal(doc.querySelectorAll('#world-player option').length,48));
  doc.querySelector('#chat-input').value='What was his winning journey?';doc.querySelector('#chat-form').dispatchEvent(new window.Event('submit',{cancelable:true}));
  await new Promise(r=>setTimeout(r,20));check('Guide response appears',()=>assert.ok(doc.querySelector('#chat-log').textContent.includes('eight times'),JSON.stringify({log:doc.querySelector('#chat-log').textContent,toast:doc.querySelector('#toast').textContent,hash:window.location.hash})));
 }
}
window.__test.openPlayer('lionel-messi');
check('Player source attribution visible',()=>assert.ok(doc.querySelector('#detail-content').textContent.includes('IMAGE PROVENANCE')));
check('Player profile exposes early development, style and sourced milestones',()=>{assert.equal(doc.querySelectorAll('.profile-section').length,3);assert.equal(doc.querySelectorAll('.career-milestones li').length,3);assert.equal(doc.querySelectorAll('.career-milestones a[href^="https:"]').length,3)});
doc.querySelector('[data-eye="machine"]').click();check('Real detection boxes drawn',()=>assert.ok(doc.querySelector('.detail-image svg rect')));
doc.querySelector('[data-eye="mask"]').click();check('Segmentation mask uses actual analysis image',()=>assert.ok(doc.querySelector('.mask-layer').src.includes('analysis')));
doc.querySelector('#detail').close();window.__test.openImport();check('Import form supports model, film and audio',()=>assert.equal(doc.querySelectorAll('#import-kind option').length,6));
doc.querySelector('#detail').close();await window.__test.openAbout();check('About page is English',()=>assert.ok(!/[\u4e00-\u9fff]/.test(doc.querySelector('#detail-content').textContent)));
doc.querySelector('#detail').close();doc.querySelector('#search-open').click();
doc.querySelector('#global-query').value='Cristiano';doc.querySelector('#global-search').dispatchEvent(new window.Event('submit',{cancelable:true}));await new Promise(r=>setTimeout(r,20));
check('Cross-media search returns photographs and original recordings',()=>{assert.ok(doc.querySelector('[data-search-collection="images"]'));assert.ok(doc.querySelector('[data-search-collection="audio"]'))});
const voiceHit=doc.querySelector('[data-search-collection="audio"]');const selectedVoiceId=voiceHit.dataset.searchAsset;voiceHit.click();
check('Voice search result opens its actual local audio file',()=>assert.ok(doc.querySelector('#detail audio').src.endsWith(archive.players.flatMap(p=>p.audio).find(a=>a.id===selectedVoiceId).url)));
check('Native cursor available in top-layer dialogs',()=>assert.ok((awaitNightCss).includes('dialog *{cursor:url(')));
await fs.writeFile(new URL('research/frontend-verification.json',root),JSON.stringify({checks,passed:checks.length,limitations:['DOM-only verification. WebGL rendering and visual browser layout were not verified by these tests.']},null,2));
await window.happyDOM.abort();window.close();console.log(`${checks.length} frontend checks passed.`);

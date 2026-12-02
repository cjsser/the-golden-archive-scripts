// DOM and lifecycle regression checks. WebGL/audio engines are mocked here;
// actual skeletal geometry, WebAudio and visual checks are separate.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {museumPositions,interactionGroups,motionCycleSample} from '../public/motion-layout.js';
import {selectNeighborhood} from '../public/spatial-voice.js';
const root=new URL('../',import.meta.url),read=p=>fs.readFile(new URL(p,root),'utf8');
const archive=JSON.parse(await read('data/archive.json')),sculptures=JSON.parse(await read('public/models/sculptures/index.json')),analysis=JSON.parse(await read('public/analysis/index.json')),narratives=JSON.parse(await read('public/data/museum-narratives.json'));
const strip=s=>s.replace(/^import .*;\r?\n/gm,'');
const html=(await read('public/index.html')).replace(/<script[\s\S]*?<\/script>/g,'').replace(/<link[^>]*>/g,'');
const app=strip(await read('public/app.js')),ui=strip(await read('public/motion-ui.js')).replace(/^const \${1,2}=.*;\r?\n/gm,'').replace(/export function /g,'function ');
const w=new Window({url:'http://127.0.0.1:8765',settings:{disableCSSFileLoading:true,disableJavaScriptFileLoading:true}}),d=w.document;
d.write(html);w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=function(){};
w.IntersectionObserver=class{observe(){}unobserve(){}disconnect(){}};w.speechSynthesis={cancel(){},speak(){},getVoices(){return[];}};
w.HTMLMediaElement.prototype.pause=function(){};
w.fetch=async path=>({ok:true,json:async()=>path==='/api/archive'?archive:path==='/api/analysis'?analysis:path==='/models/sculptures/index.json'?sculptures:path==='/data/museum-narratives.json'?narratives:{ok:true}});
w.__engines=[];
const boundary=`
function createTrophyView(){return{dispose(){}}}function createMiniSculptureView(){return{dispose(){}}}
function loadMotionLibrary(){return Promise.resolve({});}function getMotionProfile(){return{available:true,actions:[{id:'pass',label:'Pass'},{id:'jump',label:'Jump'},{id:'recover',label:'Recover'}]};}
function createReliefView(){const v={dispose(){this.disposed=true;},setMode(){},setBlend(){},async setMotion(i){this.motion=i;}};window.__engines.push(v);return v;}
function createMuseumView(c,players,s,onSelect){let id=null;const v={layer:1,dispose(){this.disposed=true;},select(next){const phase=id===next?'particles':'colour';id=next;onSelect(players.find(p=>p.id===id),phase);},setDecade(){},setMode(){},reset(){id=null;onSelect(null,'plaster');}};window.__engines.push(v);return v;}
function createMotionStage(c,players,s,{layer,onChange}){const state={layer,selectedId:null,intensity:.35,mode:'plaster',activeIds:[],loaded:48,ready:true,errors:[],paused:false};const emit=()=>onChange({...state});const v={layer,dispose(){this.disposed=true;state.activeIds=[];},select(id){state.selectedId=id;state.activeIds=[id];emit();},reset(){state.selectedId=null;state.intensity=0;state.activeIds=[];emit();},setIntensity(i){state.intensity=i;if(!i){this.reset();return;}state.activeIds=players.slice(0,i===1?48:7).map(p=>p.id);emit();},setMode(m){state.mode=m;emit();},setPaused(p){state.paused=p;emit();},getState(){return state;}};window.__engines.push(v);emit();return v;}
`;
await w.eval(`(async()=>{${boundary}\n${ui}\n${app}\nwindow.__test={render,getView:()=>activeView};})()`);
const checks=[],tick=()=>new Promise(r=>setTimeout(r,0));
async function test(name,fn){await fn();checks.push({name,passed:true});console.log('PASS',name);}
const q=s=>d.querySelector(s),click=s=>q(s).click();
async function route(name){w.history.replaceState(null,'','#'+name);await w.__test.render();await tick();}
await test('All48museumpositions exactly reproduce firstawardrings',()=>{const pos=museumPositions(archive.players);assert.equal(pos.length,48);assert.equal(new Set(pos.map(p=>p.id)).size,48);for(const p of pos)assert.ok(Math.abs(Math.hypot(p.x,p.z)-(7+(p.decade-1950)/10*5))<1e-8);});
await test('Intensity growsfromone tolocal7 toall48 deterministically',()=>{const pos=museumPositions(archive.players),id=pos[20].id;assert.deepEqual(selectNeighborhood(pos,id,0),[]);assert.deepEqual(selectNeighborhood(pos,id,.01),[id]);assert.equal(selectNeighborhood(pos,id,.36).length,7);assert.equal(selectNeighborhood(pos,id,1).length,48);});
await test('Fullintensitygroupscovereachplayeronceandmax7',()=>{const pos=museumPositions(archive.players),ids=selectNeighborhood(pos,pos[0].id,1),groups=interactionGroups(ids,pos);assert.deepEqual([...groups.flat()].sort(),[...ids].sort());assert.ok(groups.every(g=>g.length<=7));});
await test('Action changes occur only after complete clips and wrap to the resting frame',()=>{const actions=[{id:'a'},{id:'b'},{id:'c'}],clips={a:{frames:Array(91),fps:30},b:{frames:Array(151),fps:30},c:{frames:Array(61),fps:30}},nearEnd=motionCycleSample(actions,clips,2.9);assert.equal(nearEnd.action,0);assert.ok(Math.abs(nearEnd.time-2.9)<1e-10);assert.deepEqual(motionCycleSample(actions,clips,3),{action:1,time:0});assert.deepEqual(motionCycleSample(actions,clips,8),{action:2,time:0});assert.deepEqual(motionCycleSample(actions,clips,10),{action:0,time:0});});
await test('Home retainssevenchapters andno layercontrols',()=>{assert.equal(d.querySelectorAll('.chapter-grid .chapter').length,7);assert.equal(q('.museum-layer-tabs'),null);});
await route('world');
await test('Layer1remainsdefaultwithoriginalsingleandsecondclick',()=>{assert.equal(q('#world-experience').dataset.layer,'1');click('#world-enter');assert.equal(q('#world-phase').textContent,'02 / COLOUR');click('#world-enter');assert.equal(q('#world-phase').textContent,'03 / PARTICLES');assert.equal(q('#museum-chat').hidden,false);});
let previous=w.__engines.at(-1);click('[data-museum-layer="2"]');
await test('Layer2disposesoldview andremoveschat/decadecontrols',()=>{assert.equal(previous.disposed,true);assert.equal(q('#museum-chat').hidden,true);assert.equal(q('#world-decade').hidden,true);assert.equal(q('.motion-layer-controls').hidden,false);assert.equal(d.querySelectorAll('[data-layer-mode]').length,3);});
await test('Layer2playerselection/intensity/modes/pause/reset wired',()=>{q('#world-player').value='lionel-messi';q('#world-player').dispatchEvent(new w.Event('change'));assert.equal(q('#world-name').textContent,'Lionel Messi');q('#layer-intensity').value=100;q('#layer-intensity').dispatchEvent(new w.Event('input'));assert.equal(w.__test.getView().getState().activeIds.length,48);click('[data-layer-mode="particles"]');assert.equal(w.__test.getView().getState().mode,'particles');click('#layer-pause');assert.equal(w.__test.getView().getState().paused,true);click('#layer-reset');assert.equal(w.__test.getView().getState().activeIds.length,0);assert.equal(q('#layer-intensity').value,'0');});
previous=w.__engines.at(-1);click('[data-museum-layer="3"]');
await test('Layer3ownengine/hidesmaterialswitchandchat',()=>{assert.equal(previous.disposed,true);assert.equal(q('.layer-modes').hidden,true);assert.equal(q('#museum-chat').hidden,true);assert.equal(w.__test.getView().getState().layer,3);});
previous=w.__engines.at(-1);click('[data-museum-layer="1"]');
await test('ReturningLayer1disposesvoicescene/restoresoriginalcontrols',()=>{assert.equal(previous.disposed,true);assert.equal(q('#world-decade').hidden,false);assert.equal(q('#world-enter').hidden,false);assert.equal(q('#world-phase').textContent,'01 / PLASTER');assert.equal(q('.motion-layer-controls').hidden,true);click('#world-enter');click('#world-enter');assert.equal(q('#museum-chat').hidden,false);});
await test('Keyboardtabnavigationadvancescorrectly',()=>{q('.museum-layer-tabs').dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));assert.equal(q('#world-experience').dataset.layer,'2');q('.museum-layer-tabs').dispatchEvent(new w.KeyboardEvent('keydown',{key:'End',bubbles:true}));assert.equal(q('#world-experience').dataset.layer,'3');});
previous=w.__engines.at(-1);await route('models');
await test('Navigation disposesnewlayer; sculptures show three actions followed by Original',()=>{assert.equal(previous.disposed,true);assert.equal(d.querySelectorAll('[data-motion]').length,4);assert.ok(q('.sculpture-motion').previousElementSibling.querySelector('[data-model-mode]'));});
await test('Motiontoggle restoresoriginalpose andsurfacecontrolsremain',async()=>{click('[data-motion="1"]');await tick();assert.equal(w.__engines.at(-1).motion,1);assert.equal(q('[data-motion="1"]').getAttribute('aria-pressed'),'true');click('[data-motion="1"]');await tick();assert.equal(w.__engines.at(-1).motion,null);assert.equal(d.querySelectorAll('[data-model-mode]').length,2);assert.ok(q('#surface-blend'));assert.equal(q('[data-motion="original"]').getAttribute('aria-pressed'),'true');click('[data-motion="2"]');await tick();assert.equal(w.__engines.at(-1).motion,2);click('[data-motion="original"]');await tick();assert.equal(w.__engines.at(-1).motion,null);assert.equal(q('[data-motion="2"]').getAttribute('aria-pressed'),'false');assert.equal(q('[data-motion="original"]').getAttribute('aria-pressed'),'true');click('[data-motion="original"]');await tick();assert.equal(w.__engines.at(-1).motion,null);});
await test('Each of the48 sculptures receives three actions and Original',async()=>{for(const p of archive.players){click(`[data-model="${p.id}"]`);await tick();assert.equal(d.querySelectorAll('[data-motion]').length,4,p.id);const original=q('[data-motion="original"]');assert.equal(original, q('.motion-actions').lastElementChild);assert.equal(original.textContent,'04Original');assert.equal(original.getAttribute('aria-pressed'),'true');}});
await route('home');await test('Returninghomehasnoextra controls',()=>{assert.equal(q('.sculpture-motion'),null);assert.equal(q('.museum-layer-tabs'),null);assert.equal(d.querySelectorAll('.chapter-grid .chapter').length,7);});
await w.happyDOM.close();console.log(JSON.stringify({passed:checks.length,total:checks.length,scope:'DOM/mocked-engine checks; not visual or audible QA'}));

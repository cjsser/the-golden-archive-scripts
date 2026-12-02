import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {setupMotionView,normalizeSurface,disposeObject,loadMotionTrophy} from './world.js';
import {loadNeutralRig,createNeutralMotionRig} from './neutral-motion.js';
import {loadMotionLibrary} from './motion-rig.js';
import {museumPositions} from './motion-layout.js';
import {createRoundStudyFootball,skinBoot} from './study-football.js';
import {addDraftingArchitecture,monochromeObject,whiteName,createDrawingPedestal} from './drawing-scenery.js';
import {buildMatchDrawing,sampleCircuit} from './drawing-routes.js';

export function createDrawingStage(container,players,sculptures,{onChange,onError}={}){
 const view=setupMotionView(container,{dark:true,camera:[47,42,65],target:[0,1,0],maxPixelRatio:1.25});
 view.scene.background=new THREE.Color(0x030405);view.scene.fog=new THREE.FogExp2(0x030405,.003);view.renderer.toneMappingExposure=1.1;
 view.scene.traverse(o=>{if(o.isLight)o.color.set(0xffffff);});addDraftingArchitecture(view.scene);
 const places=museumPositions(players),people=new Map(players.map(p=>[p.id,p])),entries=new Map(),pickables=[];
 let disposed=false,match=null,drawing=null,selectedId=null,clock=0,last=0,paused=false,loaded=0,focus=null,lastEmit=-1,passCount=0,exchanges=[];
 for(const key of['exhibitPhase','particleFigures','solidFigures','selectedPlayer','activePlayer'])delete container.dataset[key];
 const supporting=new Map();
 const active=new Set(),errors=new Map(),balls=[],lineRoot=new THREE.Group();view.scene.add(lineRoot);
 const lineGeo=new THREE.BufferGeometry(),lineData=new Float32Array(24000),lineColour=new Float32Array(24000);
 lineGeo.setAttribute('position',new THREE.BufferAttribute(lineData,3).setUsage(THREE.DynamicDrawUsage));lineGeo.setAttribute('color',new THREE.BufferAttribute(lineColour,3).setUsage(THREE.DynamicDrawUsage));lineGeo.setDrawRange(0,0);
 const lines=new THREE.LineSegments(lineGeo,new THREE.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.95,depthWrite:false,toneMapped:false}));lines.frustumCulled=false;lineRoot.add(lines);
 view.scene.add(createDrawingPedestal());
 loadMotionTrophy().then(t=>{if(disposed){disposeObject(t);return;}t.position.y=2.5;view.scene.add(monochromeObject(t));}).catch(e=>fail('trophy',e));
 const library=loadMotionLibrary().then(result=>{if(!result.available)throw Error('The movement library could not load.');return result;});
 library.catch(e=>fail('motion',e));
 function fail(id,e){if(disposed)return;errors.set(id,e.message||String(e));onError?.(`${people.get(id)?.name||id}: ${e.message||e}`);emit();}
 function state(){return{layer:4,selectedId,matchId:match?.id||null,activeIds:[...active],supportCount:supporting.size,paused,loaded,total:players.length,ready:[...active].every(id=>entries.get(id)?.rig),errors:[...errors.entries()],passes:passCount,elapsed:clock,exchanges};}
 function emit(){if(disposed)return;container.dataset.motionLayer='4';container.dataset.selectedPlayer=selectedId||'';container.dataset.matchId=match?.id||'';container.dataset.activeFigures=active.size;container.dataset.loadedRigs=loaded;container.dataset.completedPasses=passCount;container.dataset.passingPairs=exchanges.map(e=>`${e.fromId}>${e.toId}`).join('|');container.dataset.supportingTeammates=supporting.size;onChange?.(state());}
 const ghostMaterial=new THREE.PointsMaterial({color:0xffffff,size:.042,transparent:true,opacity:.13,depthWrite:false,toneMapped:false});
 // One small, softly rasterised point silhouette per inactive player. Active
 // participants alone need skinning solves and colour-textured surface draws.
 const soft=document.createElement('canvas');soft.width=soft.height=32;const sc=soft.getContext('2d'),gradient=sc.createRadialGradient(16,16,0,16,16,16);gradient.addColorStop(0,'#ffffff');gradient.addColorStop(.3,'#ffffff99');gradient.addColorStop(1,'#ffffff00');sc.fillStyle=gradient;sc.fillRect(0,0,32,32);ghostMaterial.map=new THREE.CanvasTexture(soft);
 for(const p of places){
  const group=new THREE.Group(),figure=new THREE.Group();group.position.set(p.x,0,p.z);figure.rotation.y=p.angle;group.add(figure);view.scene.add(group);
  const hit=new THREE.Mesh(new THREE.BoxGeometry(2.5,3.4,2.4),new THREE.MeshBasicMaterial({visible:false}));hit.position.y=1.5;hit.userData.playerId=p.id;group.add(hit);pickables.push(hit);
  const name=whiteName(people.get(p.id).name,4.1);name.position.y=3.28;name.material.opacity=.9;name.userData.playerId=p.id;name.userData.nameTarget=true;group.add(name);pickables.push(name);
  const outline=[];for(let j=0;j<40;j++){const a=j/40*Math.PI*2;outline.push(new THREE.Vector3(Math.sin(a)*1.05,.035,Math.cos(a)*1.05));}const marker=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(outline),new THREE.LineBasicMaterial({color:0xffffff,transparent:true,opacity:.8,toneMapped:false}));marker.visible=false;group.add(marker);
  entries.set(p.id,{...p,group,figure,hit,name,marker,solid:null,rig:null,spec:null,ghost:null,rigLoading:null});
 }
 function appearance(e){const enabled=active.has(e.id),selected=e.id===selectedId;if(e.solid)e.solid.visible=enabled;if(e.ghost)e.ghost.visible=!enabled;e.name.visible=enabled||selected;e.name.material.opacity=1;e.marker.visible=selected;}
 async function ensureRig(e){
  if(!e.solid||e.rig||e.rigLoading||disposed)return;
  e.rigLoading=(async()=>{await library;const rig=await createNeutralMotionRig(e.solid,e.spec,{kind:'mesh',sourceFootball:false});if(disposed){rig.dispose();return;}e.rig=rig;rig.reset();emit();})().catch(error=>fail(e.id,error));return e.rigLoading;
 }
 async function loadFigure(e){
  try{
   e.spec=await loadNeutralRig(e.id,{museum:true});const gltf=await new GLTFLoader().loadAsync(e.spec.neutralUrl);if(disposed){disposeObject(gltf.scene);return;}
   const solid=normalizeSurface(gltf.scene,e.spec);solid.position.y=1.4;solid.visible=false;e.figure.add(solid);e.solid=solid;
   await ensureRig(e);if(disposed||!e.rig)return;
   // The ghost shares the source's real proportions; no billboard or substitute body.
   solid.updateMatrixWorld(true);const inv=new THREE.Matrix4().copy(e.figure.matrixWorld).invert(),points=[],v=new THREE.Vector3(),m=new THREE.Matrix4();
   solid.traverse(o=>{if(!o.isMesh)return;const attr=o.geometry.attributes.position,indices=o.geometry.attributes.archiveSkinIndex,weights=o.geometry.attributes.archiveSkinWeight,raw=[],si=[],sw=[];m.multiplyMatrices(inv,o.matrixWorld);const step=Math.max(1,Math.ceil(attr.count/1300));for(let i=0;i<attr.count;i+=step){raw.push(attr.getX(i),attr.getY(i),attr.getZ(i));for(let k=0;k<4;k++){si.push(indices.array[i*4+k]);sw.push(weights.array[i*4+k]);}}const rest=skinBoot({positions:raw,indices:si,weights:sw},e.rig.state);for(let i=0;i<rest.length;i+=3){v.fromArray(rest,i).applyMatrix4(m);points.push(v.x,v.y,v.z);}});
   const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));e.ghost=new THREE.Points(g,ghostMaterial);e.figure.add(e.ghost);loaded++;appearance(e);if(active.has(e.id))void ensureRig(e);emit();
  }catch(error){fail(e.id,error);}
 }
 const queue=[...entries.values()];async function worker(){while(queue.length&&!disposed)await loadFigure(queue.shift());}void worker();void worker();
 function restore(){for(const e of entries.values()){e.group.position.set(e.x,0,e.z);e.figure.rotation.y=e.angle;e.rig?.reset();appearance(e);}}
 function clearBalls(){for(const b of balls){view.scene.remove(b);disposeObject(b);}balls.length=0;}
 function clearSupporting(){for(const e of supporting.values()){view.scene.remove(e.group);disposeObject(e.group);}supporting.clear();}
 function addSupporting(p){
  const group=new THREE.Group();group.position.set(p.x,0,p.z);view.scene.add(group);
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(54),3));
  const body=new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color:0xffffff,transparent:true,opacity:.48,toneMapped:false}));group.add(body);
  const head=[];for(let i=0;i<18;i++){const a=i/18*Math.PI*2;head.push(new THREE.Vector3(Math.cos(a)*.18,2.44+Math.sin(a)*.18,0));}group.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(head),new THREE.LineBasicMaterial({color:0xffffff,transparent:true,opacity:.48,toneMapped:false})));
  const name=whiteName(p.name,4);name.position.y=3.02;group.add(name);const note=whiteName('TEAMMATE / LINE MARKER',3.6);note.position.y=-.3;note.material.opacity=.55;group.add(note);
  supporting.set(p.id,{...p,group,body});
 }
 function setMatch(record){
  if(disposed)return;match=record;drawing=record?buildMatchDrawing(record,places):null;clock=0;passCount=0;exchanges=[];paused=false;active.clear();for(const id of drawing?.participants||[])active.add(id);restore();clearBalls();clearSupporting();lineGeo.setDrawRange(0,0);
  for(const p of drawing?.supports||[])addSupporting(p);
  if(drawing){for(const circuit of drawing.circuits){const ball=createRoundStudyFootball(.2);view.scene.add(ball);balls.push(ball);}for(const id of active)void ensureRig(entries.get(id));}
  focus={camera:new THREE.Vector3(47,42,65),target:new THREE.Vector3(0,1,0)};emit();
 }
 function select(id){if(!entries.has(id))return;selectedId=id;for(const e of entries.values())appearance(e);emit();}
 function reset(){selectedId=null;setMatch(null);}
 const put=(p,b)=>{lineData.set([p.x,p.y,p.z],lineCount*3);lineColour.fill(b,lineCount*3,lineCount*3+3);lineCount++;};let lineCount=0;
 function frameDrawing(dt){
  if(!drawing)return;lineCount=0;passCount=0;exchanges=[];const poses=new Map(),name=id=>people.get(id)?.name||supporting.get(id)?.name||id;
  drawing.circuits.forEach((circuit,ci)=>{
   const sample=sampleCircuit(circuit,clock),ball=balls[ci];ball.position.set(sample.x,sample.y,sample.z);ball.rotation.x=clock*3;ball.rotation.z=clock;
   const loop=Math.floor(clock/circuit.duration);passCount+=loop*circuit.segments.filter(s=>s.pass&&s.passEnd).length+circuit.segments.slice(0,sample.index).filter(s=>s.pass&&s.passEnd).length;
   circuit.segments.forEach((s,i)=>{
    const progress=loop>0||i<sample.index?1:i===sample.index?sample.progress:0;if(progress<=0||!s.pass)return;
    // Three hairline offsets make a measured drawing, not a glowing tube.
    for(const y of[0,.035,.07]){put({x:s.from.x,y:s.from.y+y,z:s.from.z},y===0?.95:.19);put({x:s.from.x+(s.to.x-s.from.x)*progress,y:s.from.y+(s.to.y-s.from.y)*progress+y,z:s.from.z+(s.to.z-s.from.z)*progress},y===0?.95:.19);}
   });
   if(sample.pass){
    exchanges.push({fromId:sample.passerId,toId:sample.receiverId,from:name(sample.passerId),to:name(sample.receiverId),team:circuit.team,phase:'pass'});
    poses.set(sample.passerId,{action:'pass',progress:Math.min(.98,.42+(sample.flightElapsed+sample.progress*sample.duration)*.7),speed:0,stride:0,target:sample.passTo});
    poses.set(sample.receiverId,{action:'receive',progress:sample.flightProgress,speed:0,stride:0,target:sample.passFrom});
   }else{
    const next=circuit.segments[(sample.index+1)%circuit.segments.length];
    exchanges.push({fromId:sample.passerId,toId:next.receiverId,from:name(sample.passerId),to:name(next.receiverId),team:circuit.team,phase:'receive'});
    poses.set(sample.from.playerId,{action:sample.progress>.28?'pass':'receive',progress:Math.max(0,(sample.progress-.28)/.72*.42),speed:0,stride:0,target:next.passTo,ball:sample});
   }
  });
  for(const id of active){const e=entries.get(id),pose=poses.get(id);if(!e.rig)continue;
   if(pose){
    const angle=Math.atan2(pose.target.x-e.x,pose.target.z-e.z);const delta=Math.atan2(Math.sin(angle-e.figure.rotation.y),Math.cos(angle-e.figure.rotation.y));e.figure.rotation.y+=delta*Math.min(1,dt*8);
    // At most a small step from the existing museum anchor. No regrouping.
    let x=e.x,z=e.z;if(pose.ball){x=pose.ball.x-Math.sin(e.figure.rotation.y)*.72;z=pose.ball.z-Math.cos(e.figure.rotation.y)*.72;const d=Math.hypot(x-e.x,z-e.z);if(d>.32){x=e.x+(x-e.x)*.32/d;z=e.z+(z-e.z)*.32/d;}}
    e.group.position.x=THREE.MathUtils.lerp(e.group.position.x,x,Math.min(1,dt*7));e.group.position.z=THREE.MathUtils.lerp(e.group.position.z,z,Math.min(1,dt*7));e.rig.updateField(pose,dt);
   }else{e.rig.updateField({action:'run',progress:0,stride:0,speed:0},dt);}
  }
  for(const e of supporting.values()){
   const pose=poses.get(e.id),kick=pose?.action==='pass'?Math.sin(pose.progress*Math.PI):0;
   if(pose)e.group.rotation.y=Math.atan2(pose.target.x-e.x,pose.target.z-e.z);
   const points=[0,2.24,0,0,1.2,0,0,2.06,0,-.5,1.5,.08,0,2.06,0,.5,1.5,.08,0,1.2,0,-.2,.65,0,-.2,.65,0,-.22,.08,0,0,1.2,0,.2,.72,kick*.32,.2,.72,kick*.32,.22,.12+kick*.2,kick*.7,-.22,.08,0,-.22,.08,.25,.22,.12+kick*.2,kick*.7,.22,.12+kick*.2,.25+kick*.7];
   e.body.geometry.attributes.position.array.set(points);e.body.geometry.attributes.position.needsUpdate=true;
  }
  lineGeo.setDrawRange(0,lineCount);lineGeo.attributes.position.needsUpdate=true;lineGeo.attributes.color.needsUpdate=true;
 }
 let down=null;const downFn=e=>down={x:e.clientX,y:e.clientY};const upFn=e=>{if(!down||Math.hypot(e.clientX-down.x,e.clientY-down.y)>5){down=null;return;}down=null;const r=view.renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),view.cam);const hits=ray.intersectObjects(pickables.filter(p=>p.visible),false),hit=hits.find(h=>h.object.userData.nameTarget)||hits[0];if(hit)select(hit.object.userData.playerId);};
 view.renderer.domElement.addEventListener('pointerdown',downFn);view.renderer.domElement.addEventListener('pointerup',upFn);view.controls.addEventListener('start',()=>focus=null);
 let fpsStart=0,frames=0;
 view.frames.push(t=>{const dt=Math.max(0,Math.min(.05,t-last));last=t;if(!paused&&[...active].every(id=>entries.get(id)?.rig)){clock+=dt;frameDrawing(dt);}if(focus){view.cam.position.lerp(focus.camera,.05);view.controls.target.lerp(focus.target,.05);if(view.cam.position.distanceTo(focus.camera)<.1)focus=null;}if(t-lastEmit>.35){lastEmit=t;emit();}frames++;if(t-fpsStart>1){container.dataset.motionFps=Math.round(frames/(t-fpsStart));fpsStart=t;frames=0;}});
 emit();return{...view,select,setMatch,reset,getState:state,setPaused(value){paused=!!value;emit();},setMode(){},setIntensity(){},
  dispose(){if(disposed)return;disposed=true;for(const e of entries.values())e.rig?.dispose();view.renderer.domElement.removeEventListener('pointerdown',downFn);view.renderer.domElement.removeEventListener('pointerup',upFn);view.dispose();}
 };
}

import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {setupMotionView,loadMotionTrophy,cloudArchitecture,normalizeSurface,surfacePoints,labelSprite,disposeObject} from './world.js';
import {createTrophyReflections} from './trophy-reflections.js';
import {createCrystalPedestal} from './crystal-pedestal.js';
import {createSurfaceBlend} from './surface-blend.js';
import {createMotionRig,createPlayerSkeleton,loadMotionLibrary,getMotionProfile} from './motion-rig.js';
import {createSpatialVoiceField,selectNeighborhood} from './spatial-voice.js';
import {museumPositions,interactionGroups,motionCycleSample} from './motion-layout.js';

const palette=[0xffce74,0x62d6d1,0xc0a1ff,0xff858d,0x99d583,0x78b6ff,0xf1a6d1,0xcde57e];
const up=new THREE.Vector3(0,1,0);
function soundSprite(colour){
 const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128;
 const c=canvas.getContext('2d');c.strokeStyle=new THREE.Color(colour).getStyle();c.fillStyle='#101712';c.lineWidth=3;
 c.beginPath();c.arc(64,64,53,0,Math.PI*2);c.fill();c.stroke();c.lineWidth=5;c.lineCap='round';c.lineJoin='round';
 c.beginPath();c.moveTo(31,54);c.lineTo(45,54);c.lineTo(63,40);c.lineTo(63,88);c.lineTo(45,74);c.lineTo(31,74);c.closePath();c.stroke();
 for(const r of [17,29]){c.beginPath();c.arc(64,64,r,-.8,.8);c.stroke();}
 const texture=new THREE.CanvasTexture(canvas),sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthWrite:false}));sprite.scale.setScalar(1.6);return sprite;
}

export function createMotionStage(container,players,sculptures,{layer=2,onChange,onError}={}){
 const view=setupMotionView(container,{dark:true,camera:[47,38,63],target:[0,1.5,0]});
 view.renderer.toneMappingExposure=.95;view.scene.environmentIntensity=.5;view.controls.maxDistance=100;view.controls.minDistance=3;
 view.scene.traverse(o=>{if(o.isLight){o.intensity*=.48;o.color.set(0xffffff);}});
 view.scene.fog=new THREE.FogExp2(0x080b0c,.006);cloudArchitecture(view.scene,{railOnly:layer===3});
 const reflection=createTrophyReflections(view.renderer),centre=new THREE.Group();centre.add(createCrystalPedestal({reflection:reflection.texture}));view.scene.add(centre);
 let disposed=false,selectedId=null,intensity=layer===3?0:.35,mode='plaster',activeIds=[],activeSet=new Set(),paused=false,focus=null,clock=0,last=0,loadCount=0,libraryReady=false,motionLibrary=null;
 for(const key of ['exhibitPhase','particleFigures','solidFigures','motionFps'])delete container.dataset[key];
 const errors=new Map(),positions=museumPositions(players),playerById=new Map(players.map(p=>[p.id,p])),entries=new Map(),pickables=[],balls=[];
 const status={loaded:0,total:players.length};
 loadMotionTrophy(reflection.texture).then(obj=>{if(disposed){disposeObject(obj);return;}obj.position.y=2.5;centre.add(obj);}).catch(error=>fail('trophy',error));
 const voice=layer===3?createSpatialVoiceField(players,{onState:()=>emit(),onError:error=>{onError?.(typeof error==='string'?error:error.message||'A recording could not be played.');}}):null;
 voice?.setPositions(positions);
 function fail(id,error){if(disposed)return;errors.set(id,error?.message||String(error));onError?.(`${playerById.get(id)?.name||id}: ${error?.message||error}`);emit();}
 function emit(){if(disposed)return;container.dataset.motionLayer=layer;container.dataset.activeFigures=activeIds.length;container.dataset.selectedPlayer=selectedId||'';container.dataset.motionMode=mode;container.dataset.loadedRigs=loadCount;
  onChange?.({layer,selectedId,intensity,mode,activeIds:[...activeIds],paused,loaded:loadCount,total:players.length,ready:libraryReady,errors:[...errors.entries()],voice:voice?.getState()});
 }
 for(const p of positions){
  const group=new THREE.Group();group.position.set(p.x,0,p.z);view.scene.add(group);
  const entry={...p,group,player:playerById.get(p.id),solid:null,points:null,rig:null,pointRig:null,skeleton:null,loading:false,pointLoading:false,colour:palette[positions.indexOf(p)%palette.length],baseAngle:p.angle};entries.set(p.id,entry);
  if(layer===3){
   const icon=soundSprite(entry.colour);icon.position.y=.9;icon.userData.playerId=p.id;group.add(icon);pickables.push(icon);entry.icon=icon;
   const name=labelSprite(entry.player.name,'',3.3);name.position.y=-.25;group.add(name);entry.label=name;
  }else{
   const hit=new THREE.Mesh(new THREE.BoxGeometry(3,3.3,2.3),new THREE.MeshBasicMaterial({visible:false}));hit.position.y=1.5;hit.userData.playerId=p.id;group.add(hit);pickables.push(hit);
   entry.hit=hit;entry.figure=new THREE.Group();entry.figure.rotation.y=p.angle;group.add(entry.figure);
  }
 }
 const library=loadMotionLibrary().then(result=>{if(disposed)return;if(!result.available)throw new Error('The local MotionBricks library is unavailable. Refresh to retry.');motionLibrary=result.library;libraryReady=true;emit();return true;}).catch(error=>{fail('Motion library',error);return false;});
 async function loadFigure(entry){
  if(disposed||entry.loading)return;entry.loading=true;const item=sculptures.items[entry.id];
  if(!item){fail(entry.id,new Error('Sculpture source is missing.'));return;}
  try{
   const gltf=await new GLTFLoader().loadAsync(item.texturedMuseumUrl||item.museumUrl||item.sculptureUrl);
   if(disposed){disposeObject(gltf.scene);return;}
   const object=normalizeSurface(gltf.scene,item);object.position.y=1.4;entry.figure.add(object);entry.solid=object;
   entry.blend=createSurfaceBlend(THREE,object,{initial:mode==='plaster'?0:1});status.loaded++;
   if(await library){entry.rig=await createMotionRig(object,item,{playerId:entry.id,kind:'mesh'});if(disposed){entry.rig.dispose();return;}if(!entry.rig.available)throw new Error('The three motion clips could not load.');loadCount++;}
   if(mode==='particles')void loadPoints(entry);setAppearance(entry);emit();
  }catch(error){fail(entry.id,error);}
 }
 async function loadPoints(entry){
  if(entry.pointLoading||entry.points||disposed)return;entry.pointLoading=true;
  try{const item=sculptures.items[entry.id],object=await surfacePoints(item);if(disposed){disposeObject(object);return;}object.position.y=1.4;entry.figure.add(object);entry.points=object;
   if(await library)entry.pointRig=await createMotionRig(object,item,{playerId:entry.id,kind:'points'});
   if(disposed){entry.pointRig?.dispose();return;}setAppearance(entry);
  }catch(error){fail(entry.id,error);}
 }
 async function loadSkeleton(entry){
  if(entry.skeleton||entry.loading||disposed)return;entry.loading=true;
  try{if(!await library)return;const skeleton=await createPlayerSkeleton(entry.id,entry.colour);if(disposed){skeleton.dispose();return;}entry.skeleton=skeleton;skeleton.object.position.y=1.4;entry.group.add(skeleton.object);skeleton.object.visible=activeSet.has(entry.id);
   const parents=getMotionProfile(entry.id).rig.parents,edges=parents.map((p,i)=>[p,i]).filter(([p])=>p>=0),geometry=new THREE.BufferGeometry();
   geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(edges.length*6*8),3));geometry.setAttribute('color',new THREE.BufferAttribute(new Float32Array(edges.length*6*8),3));
   const trail=new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.38,depthWrite:false}));trail.position.y=1.4;trail.frustumCulled=false;trail.visible=false;entry.group.add(trail);entry.trail={object:trail,edges,samples:[],last:-1};
   loadCount++;emit();}
  catch(error){fail(entry.id,error);}finally{entry.loading=false;}
 }
 // Bound concurrent model loading to avoid decoding all textures on the same frame.
 if(layer===2){const queue=[...entries.values()];async function worker(){while(queue.length&&!disposed)await loadFigure(queue.shift());}void worker();void worker();}
 function setAppearance(e){if(layer===2){if(e.solid)e.solid.visible=mode!=='particles';if(e.points){e.points.visible=mode==='particles';const blend=e.points.userData.surfacePoints?.userData.colourBlend;if(blend)blend.value=1;}e.blend?.set(mode==='plaster'?0:1);}}
 function rebuild(){
  activeIds=selectedId?selectNeighborhood(positions,selectedId,intensity):[];activeSet=new Set(activeIds);
  for(const e of entries.values()){
   if(!activeSet.has(e.id)){e.rig?.reset();e.pointRig?.reset();e.skeleton?.reset();e.group.position.set(e.x,0,e.z);if(e.figure)e.figure.rotation.y=e.baseAngle;}
   if(e.skeleton)e.skeleton.object.visible=activeSet.has(e.id);
   if(e.trail&&!activeSet.has(e.id)){e.trail.samples=[];e.trail.last=-1;e.trail.object.visible=false;}
   if(e.icon){e.icon.material.opacity=activeSet.has(e.id)?1:.65;e.icon.scale.setScalar(e.id===selectedId?1.9:1.6);}
   if(layer===3&&activeSet.has(e.id))void loadSkeleton(e);
  }
  for(const ball of balls){view.scene.remove(ball.object);disposeObject(ball.object);}balls.length=0;
  if(layer===2)for(const members of interactionGroups(activeIds,positions)){
   const object=new THREE.Mesh(new THREE.IcosahedronGeometry(.19,2),new THREE.MeshStandardMaterial({color:0xe5dfc5,roughness:.6,wireframe:mode==='particles'}));object.visible=members.length>0;view.scene.add(object);balls.push({members,object});
  }
  emit();
 }
 function focusSelection(){
  if(!selectedId)return;const e=entries.get(selectedId),radial=new THREE.Vector3(e.x,0,e.z).normalize(),spread=THREE.MathUtils.smoothstep(intensity,.4,1);
  focus={target:new THREE.Vector3(e.x,1.3,e.z).lerp(new THREE.Vector3(0,1.5,0),spread),camera:new THREE.Vector3(e.x,9,e.z).addScaledVector(radial,17).lerp(new THREE.Vector3(47,38,63),spread)};
 }
 function select(id){if(!entries.has(id))return;selectedId=id;if(intensity<=0)intensity=layer===3?.05:.35;paused=false;
  if(voice){void voice.setSelection(id);void voice.setIntensity(intensity);}rebuild();
  focusSelection();
 }
 function reset(){selectedId=null;intensity=0;paused=false;clock=0;voice?.stop();rebuild();focus={target:new THREE.Vector3(0,1.5,0),camera:new THREE.Vector3(47,38,63)};}
 let down=null,fpsCount=0,fpsEpoch=0;
 const pointerDown=e=>down={x:e.clientX,y:e.clientY};
 const pointerUp=e=>{if(!down||Math.hypot(e.clientX-down.x,e.clientY-down.y)>5)return;down=null;const r=view.renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),view.cam);const hit=ray.intersectObjects(pickables,false)[0];if(hit)select(hit.object.userData.playerId);};
 view.renderer.domElement.addEventListener('pointerdown',pointerDown);view.renderer.domElement.addEventListener('pointerup',pointerUp);
 const keys=new Set(),keyDown=e=>{if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||document.querySelector('dialog[open]'))return;if(['w','a','s','d','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){keys.add(e.key);e.preventDefault();focus=null;}},keyUp=e=>keys.delete(e.key),blur=()=>keys.clear();
 window.addEventListener('keydown',keyDown);window.addEventListener('keyup',keyUp);window.addEventListener('blur',blur);view.controls.addEventListener('start',()=>focus=null);
 view.frames.push(t=>{
  fpsCount++;if(t-fpsEpoch>=1){container.dataset.motionFps=String(Math.round(fpsCount/(t-fpsEpoch)));fpsEpoch=t;fpsCount=0;}
  const dt=Math.min(.05,Math.max(0,t-last));last=t;if(!paused)clock+=dt;
  if(focus){view.cam.position.lerp(focus.camera,.055);view.controls.target.lerp(focus.target,.055);if(view.cam.position.distanceTo(focus.camera)<.08)focus=null;}
  if(keys.size){const forward=view.controls.target.clone().sub(view.cam.position);forward.y=0;forward.normalize();const right=new THREE.Vector3().crossVectors(forward,up),move=new THREE.Vector3();if(keys.has('w')||keys.has('ArrowUp'))move.add(forward);if(keys.has('s')||keys.has('ArrowDown'))move.sub(forward);if(keys.has('a')||keys.has('ArrowLeft'))move.sub(right);if(keys.has('d')||keys.has('ArrowRight'))move.add(right);move.multiplyScalar(dt*9);view.cam.position.add(move);view.controls.target.add(move);}
  if(!paused){
   for(const [index,id] of activeIds.entries()){
    const e=entries.get(id),profile=getMotionProfile(id),sample=motionCycleSample(profile.actions,motionLibrary?.clips||{},clock+index*.37,motionLibrary?.fps||30),time=sample.time,action=sample.action;
    if(layer===3){e.skeleton?.update(time,action,1);if(e.skeleton)e.skeleton.object.visible=true;
     if(e.trail&&clock-e.trail.last>.14){const trail=e.trail;trail.last=clock;trail.samples.unshift(e.skeleton.getJointPositions());trail.samples.length=Math.min(8,trail.samples.length);const geometry=trail.object.geometry,p=geometry.attributes.position.array,c=geometry.attributes.color.array,colour=new THREE.Color(e.colour);let vertex=0;
      trail.samples.forEach((sample,age)=>{for(const [a,b] of trail.edges)for(const index of [a,b]){sample[index].toArray(p,vertex*3);colour.clone().multiplyScalar((1-age/9)*.65).toArray(c,vertex*3);vertex++;}});geometry.setDrawRange(0,vertex);geometry.attributes.position.needsUpdate=true;geometry.attributes.color.needsUpdate=true;trail.object.visible=true;
     }
    }
    else{(mode==='particles'?e.pointRig:e.rig)?.update(time,action,1);}
   }
   for(const ball of balls){
    const {members,object}=ball,cycle=clock/3.6,turn=Math.floor(cycle)%members.length,u=cycle%1,a=entries.get(members[turn]),b=entries.get(members[(turn+1)%members.length]);
    object.position.set(THREE.MathUtils.lerp(a.x,b.x,u),.28+Math.sin(u*Math.PI)*(turn%3===2?2.8:.7),THREE.MathUtils.lerp(a.z,b.z,u));object.rotation.x=clock*4;object.rotation.z=clock*2;
    for(const id of members){const e=entries.get(id),target=id===a.id?b:a;if(target!==e){const angle=Math.atan2(target.x-e.x,target.z-e.z);e.figure.rotation.y+=Math.atan2(Math.sin(angle-e.figure.rotation.y),Math.cos(angle-e.figure.rotation.y))*.04;}}
   }
  }
  if(voice)voice.syncListener(view.cam.position,view.controls.target);
 });
 emit();
 return{...view,status,select,reset,getState:()=>({layer,selectedId,intensity,mode,activeIds:[...activeIds],paused,loaded:loadCount,ready:libraryReady,errors:[...errors.entries()]}),
  setIntensity(value){intensity=THREE.MathUtils.clamp(Number(value)||0,0,1);if(!intensity){reset();return;}if(voice&&!paused)void voice.setIntensity(intensity);rebuild();focusSelection();},
  setMode(value){if(!['plaster','colour','particles'].includes(value))return;mode=value;for(const e of entries.values()){if(mode==='particles')void loadPoints(e);setAppearance(e);}for(const b of balls)b.object.material.wireframe=mode==='particles';emit();},
  setPaused(value){paused=!!value;if(voice){if(paused)voice.stop();else if(selectedId){void voice.setSelection(selectedId);void voice.setIntensity(intensity);}}emit();},
  dispose(){disposed=true;voice?.dispose();for(const e of entries.values()){e.rig?.dispose();e.pointRig?.dispose();e.skeleton?.dispose();e.blend?.dispose();}window.removeEventListener('keydown',keyDown);window.removeEventListener('keyup',keyUp);window.removeEventListener('blur',blur);view.renderer.domElement.removeEventListener('pointerdown',pointerDown);view.renderer.domElement.removeEventListener('pointerup',pointerUp);view.dispose();reflection.dispose();}
 };
}

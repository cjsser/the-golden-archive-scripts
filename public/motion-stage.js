import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {setupMotionView,loadMotionTrophy,cloudArchitecture,normalizeSurface,surfacePoints,labelSprite,disposeObject} from './world.js';
import {createTrophyReflections} from './trophy-reflections.js';
import {createCrystalPedestal} from './crystal-pedestal.js';
import {createSurfaceBlend} from './surface-blend.js';
import {createPlayerSkeleton,loadMotionLibrary,getMotionProfile} from './motion-rig.js';
import {loadNeutralRig,createNeutralMotionRig} from './neutral-motion.js';
import {createSpatialVoiceField,selectNeighborhood} from './spatial-voice.js';
import {createMemoryFlow} from './white-memory.js';
import {museumPositions,motionCycleSample} from './motion-layout.js';
import {addDraftingArchitecture,monochromeObject,whiteName,createDrawingPedestal} from './drawing-scenery.js';
import {createFootballField} from './football-field.js';

const palette=[0xffce74,0x62d6d1,0xc0a1ff,0xff858d,0x99d583,0x78b6ff,0xf1a6d1,0xcde57e];
const up=new THREE.Vector3(0,1,0);
function fieldFootball(){
 const root=new THREE.Group(),solid=new THREE.Group(),radius=.23;
 solid.add(new THREE.Mesh(new THREE.SphereGeometry(radius,32,24),new THREE.MeshStandardMaterial({color:0xf1eee4,roughness:.7})));
 const ico=new THREE.IcosahedronGeometry(1,0),vertices=[];
 for(let i=0;i<ico.attributes.position.count;i++){const v=new THREE.Vector3().fromBufferAttribute(ico.attributes.position,i).normalize();if(!vertices.some(p=>p.distanceToSquared(v)<1e-8))vertices.push(v);}ico.dispose();
 const black=new THREE.MeshStandardMaterial({color:0x171b1c,roughness:.8});
 for(const v of vertices){
  const near=vertices.filter(p=>p!==v).sort((a,b)=>b.dot(v)-a.dot(v)).slice(0,5),axis=near[0].clone().addScaledVector(v,-near[0].dot(v)).normalize(),side=new THREE.Vector3().crossVectors(v,axis);
  const ring=near.map(p=>v.clone().multiplyScalar(2).add(p).normalize()).sort((a,b)=>Math.atan2(a.dot(side),a.dot(axis))-Math.atan2(b.dot(side),b.dot(axis))),positions=[];
  function triangle(a,b,c,depth){if(!depth){for(const p of[a,b,c])positions.push(...p.clone().multiplyScalar(radius*1.003).toArray());return;}const ab=a.clone().add(b).normalize(),bc=b.clone().add(c).normalize(),ca=c.clone().add(a).normalize();triangle(a,ab,ca,depth-1);triangle(ab,b,bc,depth-1);triangle(ca,bc,c,depth-1);triangle(ab,bc,ca,depth-1);}
  for(let i=0;i<5;i++)triangle(v,ring[i],ring[(i+1)%5],3);
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.computeVertexNormals();solid.add(new THREE.Mesh(geometry,black));
 }
 const pos=[],col=[];
 for(let i=0;i<1300;i++){const y=1-2*(i+.5)/1300,r=Math.sqrt(1-y*y),a=i*Math.PI*(3-Math.sqrt(5)),p=new THREE.Vector3(Math.cos(a)*r,y,Math.sin(a)*r);pos.push(...p.clone().multiplyScalar(radius).toArray());const dark=vertices.some(v=>v.dot(p)>.935),c=dark?.08:.9;col.push(c,c,c);}
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
 const points=new THREE.Points(geo,new THREE.PointsMaterial({size:.025,vertexColors:true}));root.add(solid,points);root.userData.setMode=mode=>{solid.visible=mode!=='particles';points.visible=mode==='particles';};return root;
}
function soundSprite(colour){
 const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128;
 const c=canvas.getContext('2d');c.strokeStyle=new THREE.Color(colour).getStyle();c.fillStyle='#050505';c.lineWidth=3;
 c.beginPath();c.arc(64,64,53,0,Math.PI*2);c.fill();c.stroke();c.lineWidth=5;c.lineCap='round';c.lineJoin='round';
 c.beginPath();c.moveTo(31,54);c.lineTo(45,54);c.lineTo(63,40);c.lineTo(63,88);c.lineTo(45,74);c.lineTo(31,74);c.closePath();c.stroke();
 for(const r of [17,29]){c.beginPath();c.arc(64,64,r,-.8,.8);c.stroke();}
 const texture=new THREE.CanvasTexture(canvas),sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthWrite:false}));sprite.scale.setScalar(1.6);return sprite;
}

export function createMotionStage(container,players,sculptures,{layer=2,onChange,onError}={}){
 const view=setupMotionView(container,{dark:true,camera:[47,38,63],target:[0,1.5,0],maxPixelRatio:layer===2?1.25:1.8});
 view.renderer.toneMappingExposure=.95;view.scene.environmentIntensity=.5;view.controls.maxDistance=100;view.controls.minDistance=3;
 view.scene.traverse(o=>{if(o.isLight){o.intensity*=.48;o.color.set(0xffffff);}});
 view.scene.fog=new THREE.FogExp2(0x080b0c,.006);if(layer===3)addDraftingArchitecture(view.scene);else cloudArchitecture(view.scene);
 const reflection=createTrophyReflections(view.renderer),centre=new THREE.Group();const pedestal=layer===3?createDrawingPedestal():createCrystalPedestal({reflection:reflection.texture});centre.add(pedestal);view.scene.add(centre);
 let disposed=false,selectedId=null,intensity=layer===3?0:.35,mode='plaster',activeIds=[],activeSet=new Set(),paused=false,focus=null,clock=0,last=0,loadCount=0,libraryReady=false,motionLibrary=null;
 for(const key of ['exhibitPhase','particleFigures','solidFigures','motionFps','matchId','completedPasses','passingPairs','supportingTeammates'])delete container.dataset[key];
 const errors=new Map(),positions=museumPositions(players),playerById=new Map(players.map(p=>[p.id,p])),entries=new Map(),pickables=[],balls=[];
 const status={loaded:0,total:players.length};
 const field=layer===2?createFootballField(positions):null;
 loadMotionTrophy(reflection.texture).then(obj=>{if(disposed){disposeObject(obj);return;}obj.position.y=2.5;centre.add(layer===3?monochromeObject(obj):obj);}).catch(error=>fail('trophy',error));
 const voice=layer===3?createSpatialVoiceField(players,{onState:()=>emit(),onError:error=>{onError?.(typeof error==='string'?error:error.message||'A recording could not be played.');}}):null;
 voice?.setPositions(positions);
 function fail(id,error){if(disposed)return;errors.set(id,error?.message||String(error));onError?.(`${playerById.get(id)?.name||id}: ${error?.message||error}`);emit();}
 function emit(){if(disposed)return;container.dataset.motionLayer=layer;container.dataset.activeFigures=activeIds.length;container.dataset.selectedPlayer=selectedId||'';container.dataset.motionMode=mode;container.dataset.loadedRigs=loadCount;
  onChange?.({layer,selectedId,intensity,mode,activeIds:[...activeIds],paused,loaded:loadCount,total:players.length,ready:libraryReady,errors:[...errors.entries()],voice:voice?.getState()});
 }
 for(const p of positions){
  const group=new THREE.Group();group.position.set(p.x,0,p.z);view.scene.add(group);
  const entry={...p,group,player:playerById.get(p.id),solid:null,points:null,rig:null,pointRig:null,skeleton:null,loading:false,pointLoading:false,colour:layer===3?0xffffff:palette[positions.indexOf(p)%palette.length],baseAngle:p.angle};entries.set(p.id,entry);
  if(layer===3){
   const icon=soundSprite(entry.colour);icon.position.y=.9;icon.userData.playerId=p.id;group.add(icon);pickables.push(icon);entry.icon=icon;
   const name=whiteName(entry.player.name,3.3);name.position.y=-.25;group.add(name);entry.label=name;
  }else{
   const hit=new THREE.Mesh(new THREE.BoxGeometry(3,3.3,2.3),new THREE.MeshBasicMaterial({visible:false}));hit.position.y=1.5;hit.userData.playerId=p.id;group.add(hit);pickables.push(hit);
   entry.hit=hit;entry.figure=new THREE.Group();entry.figure.rotation.y=p.angle;group.add(entry.figure);
  }
 }
 const flow=layer===3?createMemoryFlow(view,entries):null;
 const library=loadMotionLibrary().then(result=>{if(disposed)return;if(!result.available)throw new Error('The local MotionBricks library is unavailable. Refresh to retry.');motionLibrary=result.library;libraryReady=true;emit();return true;}).catch(error=>{fail('Motion library',error);return false;});
 async function loadFigure(entry){
  if(disposed||entry.loading)return;entry.loading=true;const item=sculptures.items[entry.id];
  if(!item){fail(entry.id,new Error('Sculpture source is missing.'));return;}
  try{
   if(!await library)throw new Error('The local motion library could not load.');
   const spec=await loadNeutralRig(entry.id,{museum:true});entry.motionSpec=spec;
   const gltf=await new GLTFLoader().loadAsync(spec.neutralUrl);
   if(disposed){disposeObject(gltf.scene);return;}
   const object=normalizeSurface(gltf.scene,spec);object.position.y=1.4;entry.figure.add(object);entry.solid=object;
   entry.rig=await createNeutralMotionRig(object,spec,{kind:'mesh',sourceFootball:false});if(disposed){entry.rig.dispose();return;}
   entry.blend=createSurfaceBlend(THREE,object,{initial:mode==='plaster'?0:1});status.loaded++;loadCount++;
   if(mode==='particles')void loadPoints(entry);setAppearance(entry);emit();
  }catch(error){fail(entry.id,error);}
 }
 async function loadPoints(entry){
  if(!entry.rig||entry.pointLoading||entry.points||disposed)return;entry.pointLoading=true;
  try{const spec=entry.motionSpec||await loadNeutralRig(entry.id,{museum:true}),object=await surfacePoints(spec);if(disposed){disposeObject(object);return;}object.position.y=1.4;entry.figure.add(object);entry.points=object;
   if(await library)entry.pointRig=await createNeutralMotionRig(object,spec,{kind:'points',sourceFootball:false,sharedState:entry.rig?.state});
   if(disposed){entry.pointRig?.dispose();return;}setAppearance(entry);
  }catch(error){fail(entry.id,error);}
 }
 async function loadSkeleton(entry){
  if(entry.skeleton||entry.loading||disposed)return;entry.loading=true;
  try{if(!await library)return;const skeleton=await createPlayerSkeleton(entry.id,entry.colour);if(disposed){skeleton.dispose();return;}entry.skeleton=skeleton;skeleton.object.position.y=1.4;entry.group.add(skeleton.object);skeleton.object.visible=false;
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
   if(e.skeleton)e.skeleton.object.visible=false;
   if(e.trail&&!activeSet.has(e.id)){e.trail.samples=[];e.trail.last=-1;e.trail.object.visible=false;}
   if(e.icon){e.icon.material.opacity=activeSet.has(e.id)?1:.65;e.icon.scale.setScalar(e.id===selectedId?1.9:1.6);}
   if(layer===3&&activeSet.has(e.id))void loadSkeleton(e);
  }
  for(const ball of balls){if(ball.object){view.scene.remove(ball.object);disposeObject(ball.object);}}balls.length=0;
  if(field){field.configure(activeIds);for(const drill of field.groups){const object=fieldFootball();object.userData.setMode(mode);view.scene.add(object);balls.push({drill,object});}}
  emit();
 }
 function focusSelection(){
  if(!selectedId)return;const e=entries.get(selectedId),radial=new THREE.Vector3(e.x,0,e.z).normalize(),spread=THREE.MathUtils.smoothstep(intensity,.4,1);
  if(field&&activeIds.length){
   // Frame the running area, including the receiving player and ball route.
   // Flat ground bounds are projected into the actual camera frustum rather
   // than using a single-figure portrait distance for an entire passing drill.
   const target=new THREE.Vector3();for(const id of activeIds){const p=entries.get(id);target.x+=p.x;target.z+=p.z;}target.divideScalar(activeIds.length);target.y=1.2;
   const direction=new THREE.Vector3(radial.x,.58,radial.z).normalize().lerp(new THREE.Vector3(47,38,63).normalize(),spread).normalize();
   const right=new THREE.Vector3().crossVectors(up,direction).normalize(),screenUp=new THREE.Vector3().crossVectors(direction,right).normalize();
   const tanV=Math.tan(THREE.MathUtils.degToRad(view.cam.fov/2)),tanH=tanV*view.cam.aspect,delta=new THREE.Vector3();let distance=18;
   for(const id of activeIds){const p=entries.get(id);for(const x of[-6.8,6.8])for(const z of[-6.8,6.8])for(const y of[0,3.2]){delta.set(p.x+x,y,p.z+z).sub(target);distance=Math.max(distance,delta.dot(direction)+Math.max(Math.abs(delta.dot(right))/tanH,Math.abs(delta.dot(screenUp))/tanV));}}
   distance*=1.045;view.controls.maxDistance=Math.max(100,distance*1.05);focus={target,camera:target.clone().addScaledVector(direction,distance)};return;
  }
  focus={target:new THREE.Vector3(e.x,1.3,e.z).lerp(new THREE.Vector3(0,1.5,0),spread),camera:new THREE.Vector3(e.x,9,e.z).addScaledVector(radial,17).lerp(new THREE.Vector3(47,38,63),spread)};
 }
 function select(id){if(!entries.has(id))return;selectedId=id;if(intensity<=0)intensity=layer===3?.05:.35;paused=false;
  if(voice){void voice.setSelection(id);void voice.setIntensity(intensity);}rebuild();
  focusSelection();
 }
 function reset(){selectedId=null;intensity=0;paused=false;clock=0;voice?.stop();flow?.reset();field?.reset();rebuild();focus={target:new THREE.Vector3(0,1.5,0),camera:new THREE.Vector3(47,38,63)};}
 let down=null,fpsCount=0,fpsEpoch=0,telemetryAt=0,qualityAt=0;
 const pointerDown=e=>down={x:e.clientX,y:e.clientY};
 const pointerUp=e=>{if(!down||Math.hypot(e.clientX-down.x,e.clientY-down.y)>5)return;down=null;const r=view.renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),view.cam);const hit=ray.intersectObjects(pickables,false)[0];if(hit)select(hit.object.userData.playerId);};
 view.renderer.domElement.addEventListener('pointerdown',pointerDown);view.renderer.domElement.addEventListener('pointerup',pointerUp);
 const keys=new Set(),keyDown=e=>{if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||document.querySelector('dialog[open]'))return;if(['w','a','s','d','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){keys.add(e.key);e.preventDefault();focus=null;}},keyUp=e=>keys.delete(e.key),blur=()=>keys.clear();
 window.addEventListener('keydown',keyDown);window.addEventListener('keyup',keyUp);window.addEventListener('blur',blur);view.controls.addEventListener('start',()=>focus=null);
 view.frames.push(t=>{
  fpsCount++;if(t-fpsEpoch>=1){
   const fps=fpsCount/(t-fpsEpoch);container.dataset.motionFps=String(Math.round(fps));fpsEpoch=t;fpsCount=0;
   // Rendering resolution adapts only in the moving field. Geometry, textures,
   // HTML controls and the individual sculpture viewer retain their detail.
   if(layer===2&&loadCount===players.length&&t-qualityAt>3){
    const current=view.renderer.getPixelRatio(),maximum=Math.min(devicePixelRatio,1.25),minimum=Math.min(maximum,.8);
    const next=fps<40?Math.max(minimum,current-.15):fps>65?Math.min(maximum,current+.05):current;
    if(Math.abs(next-current)>.01){view.renderer.setPixelRatio(next);view.renderer.setSize(container.clientWidth,container.clientHeight);qualityAt=t;}
    container.dataset.renderScale=view.renderer.getPixelRatio().toFixed(2);
   }
  }
  const dt=Math.min(.05,Math.max(0,t-last));last=t;if(!paused)clock+=dt;
  if(focus){view.cam.position.lerp(focus.camera,.055);view.controls.target.lerp(focus.target,.055);if(view.cam.position.distanceTo(focus.camera)<.08)focus=null;}
  if(keys.size){const forward=view.controls.target.clone().sub(view.cam.position);forward.y=0;forward.normalize();const right=new THREE.Vector3().crossVectors(forward,up),move=new THREE.Vector3();if(keys.has('w')||keys.has('ArrowUp'))move.add(forward);if(keys.has('s')||keys.has('ArrowDown'))move.sub(forward);if(keys.has('a')||keys.has('ArrowLeft'))move.sub(right);if(keys.has('d')||keys.has('ArrowRight'))move.add(right);move.multiplyScalar(dt*9);view.cam.position.add(move);view.controls.target.add(move);}
  if(!paused){
   if(field){
    field.advance(dt);
    for(const a of field.actors.values()){
     const e=entries.get(a.id);e.group.position.set(a.x,0,a.z);
     if(!a.active)continue;e.figure.rotation.y=a.yaw;
     // Both GPU representations read the same joint palette: one pose solve
     // per player, with no restart or stale pose when appearance changes.
     const animation=field.animation(a.id);e.rig?.updateField(animation,dt);
    }
    for(const {drill,object} of balls){const b=drill.ball;object.position.set(b.x,b.y,b.z);object.rotation.set(b.spin,0,b.spin*.37);}
    if(t-telemetryAt>.5){telemetryAt=t;const state=field.getState();container.dataset.completedPasses=state.passes;container.dataset.completedHeaders=state.headers;container.dataset.renderTriangles=view.renderer.info.render.triangles;container.dataset.renderCalls=view.renderer.info.render.calls;}
   }else for(const [index,id] of activeIds.entries()){
    const e=entries.get(id),profile=getMotionProfile(id),sample=motionCycleSample(profile.actions,motionLibrary?.clips||{},clock+index*.37,motionLibrary?.fps||30),time=sample.time,action=sample.action;
    if(layer===3){e.skeleton?.update(time,action,1);e.motionTime=time;e.motionAction=profile.actions[action]?.id;}
   }
  }
  if(flow&&!paused)flow.update(clock,activeIds,intensity,voice?.getEnergy()||0);
  if(voice)voice.syncListener(view.cam.position,view.controls.target);
 });
 emit();
 return{...view,status,select,reset,getState:()=>({layer,selectedId,intensity,mode,activeIds:[...activeIds],paused,loaded:loadCount,ready:libraryReady,errors:[...errors.entries()],field:field?.getState()}),
  setIntensity(value){intensity=THREE.MathUtils.clamp(Number(value)||0,0,1);if(!intensity){reset();return;}if(voice&&!paused)void voice.setIntensity(intensity);rebuild();focusSelection();},
  setMode(value){if(!['plaster','colour','particles'].includes(value))return;mode=value;for(const e of entries.values()){if(mode==='particles')void loadPoints(e);setAppearance(e);}for(const b of balls)b.object.userData.setMode(mode);emit();},
  setPaused(value){paused=!!value;if(voice){if(paused)voice.stop();else if(selectedId){void voice.setSelection(selectedId);void voice.setIntensity(intensity);}}emit();},
  dispose(){disposed=true;voice?.dispose();flow?.dispose();for(const e of entries.values()){e.rig?.dispose();e.pointRig?.dispose();e.skeleton?.dispose();e.blend?.dispose();}window.removeEventListener('keydown',keyDown);window.removeEventListener('keyup',keyUp);window.removeEventListener('blur',blur);view.renderer.domElement.removeEventListener('pointerdown',pointerDown);view.renderer.domElement.removeEventListener('pointerup',pointerUp);view.dispose();reflection.dispose();}
 };
}

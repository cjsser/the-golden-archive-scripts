import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {MeshSurfaceSampler} from 'three/addons/math/MeshSurfaceSampler.js';
import {PLYLoader} from 'three/addons/loaders/PLYLoader.js';
import {exhibitBounds,frameDistance,frameBoxDistance} from './scene-framing.js';
import {createSurfaceBlend} from './surface-blend.js';
import {nextExhibitSelection,exhibitAppearance,exhibitFacing} from './museum-selection.js';
import {createTrophyReflections} from './trophy-reflections.js';
import {createCrystalPedestal} from './crystal-pedestal.js';
import {loadMotionLibrary} from './motion-rig.js';
import {loadNeutralRig,createNeutralMotionRig} from './neutral-motion.js';

const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
const gold=0xb89950,loader=new GLTFLoader();
function disposeObject(root){const textures=new Set(),materials=new Set(),geometries=new Set();root.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material)for(const m of Array.isArray(o.material)?o.material:[o.material]){materials.add(m);for(const value of Object.values(m))if(value?.isTexture)textures.add(value);}});textures.forEach(t=>t.dispose());materials.forEach(m=>m.dispose());geometries.forEach(g=>g.dispose());}
function setup(container,{dark=false,camera=[5,3,7],target=[0,1,0],maxPixelRatio=1.8,tightFraming=false}={}){
 let renderer;
 try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:!dark,powerPreference:'high-performance'});}catch(e){container.innerHTML='<div class="empty"><strong>3D VIEW</strong>WebGL is unavailable. Please use a browser with hardware acceleration.</div>';throw e;}
 renderer.setPixelRatio(Math.min(devicePixelRatio,maxPixelRatio));renderer.setClearColor(dark?0x080b0c:0x080909,dark?1:0);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=dark?1.4:1.15;container.prepend(renderer.domElement);
 const scene=new THREE.Scene();const cam=new THREE.PerspectiveCamera(38,1,.05,300);cam.position.set(...camera);
 const controls=new OrbitControls(cam,renderer.domElement);controls.target.set(...target);controls.enableDamping=true;controls.dampingFactor=.065;controls.minDistance=2;controls.maxDistance=120;controls.maxPolarAngle=Math.PI*.48;
 const pmrem=new THREE.PMREMGenerator(renderer);const room=new RoomEnvironment();const env=pmrem.fromScene(room,.04);scene.environment=env.texture;room.dispose();pmrem.dispose();
 scene.add(new THREE.HemisphereLight(0xfff8df,0x302717,dark?1.4:2.1));let key=new THREE.DirectionalLight(0xffedb3,4);key.position.set(5,8,5);scene.add(key);let rim=new THREE.DirectionalLight(0xffffff,2);rim.position.set(-4,5,-6);scene.add(rim);
 const frames=[];let active=true,raf,disposed=false,framed=null,renderEffect=null;const clock=new THREE.Clock();
 function fittedDistance(direction){
  if(!tightFraming)return frameDistance(framed.radius,cam.fov,cam.aspect);
  return frameBoxDistance(framed,direction,cam.fov,cam.aspect);
 }
 function frameObject(object){framed=exhibitBounds(object);const direction=cam.position.clone().sub(controls.target).normalize();controls.target.copy(framed.center);cam.position.copy(framed.center).addScaledVector(direction,fittedDistance(direction));controls.maxDistance=Math.max(20,cam.position.distanceTo(controls.target)*3);cam.updateProjectionMatrix();}
 function resize(){if(disposed)return;let w=container.clientWidth,h=container.clientHeight;if(!w||!h)return;renderer.setSize(w,h);renderEffect?.setSize(w,h);cam.aspect=w/h;cam.updateProjectionMatrix();if(framed){const direction=cam.position.clone().sub(controls.target).normalize();cam.position.copy(framed.center).addScaledVector(direction,fittedDistance(direction));}}
 const observer=new ResizeObserver(resize);observer.observe(container);resize();
 const visibility=new IntersectionObserver(([entry])=>active=entry.isIntersecting);visibility.observe(container);
 function setRenderEffect(effect){renderEffect?.dispose();renderEffect=effect;if(effect)effect.setSize(container.clientWidth||1,container.clientHeight||1);}
 function render(){if(disposed)return;raf=requestAnimationFrame(render);if(!active||document.hidden)return;let t=clock.getElapsedTime();frames.forEach(fn=>fn(t));controls.update();if(renderEffect)renderEffect.render();else renderer.render(scene,cam);}render();
 function dispose(){disposed=true;cancelAnimationFrame(raf);observer.disconnect();visibility.disconnect();controls.dispose();setRenderEffect(null);disposeObject(scene);env.dispose();renderer.dispose();renderer.domElement.remove();}
 return{renderer,scene,cam,controls,frames,frameObject,setRenderEffect,dispose,isDisposed:()=>disposed};
}
function particles(count,radius,height,color=gold,size=.025){const positions=new Float32Array(count*3);for(let i=0;i<count;i++){let a=Math.random()*Math.PI*2,r=Math.sqrt(Math.random())*radius;positions[i*3]=Math.cos(a)*r;positions[i*3+1]=Math.random()*height;positions[i*3+2]=Math.sin(a)*r;}const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(positions,3));return new THREE.Points(geo,new THREE.PointsMaterial({color,size,transparent:true,opacity:.65,depthWrite:false}));}
function normalizeModel(obj,height){const box=new THREE.Box3().setFromObject(obj);let size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());obj.position.sub(center);const root=new THREE.Group();root.add(obj);root.scale.setScalar(height/(size.y||1));return root;}
async function trophy(reflection){const gltf=await loader.loadAsync('/models/trophy.glb');if(reflection)gltf.scene.traverse(o=>{if(o.isMesh)for(const material of Array.isArray(o.material)?o.material:[o.material]){material.envMap=reflection;material.envMapIntensity=.85;}});return normalizeModel(gltf.scene,3.1);}
function sampleObject(obj,count=16000,color=null){obj.updateMatrixWorld(true);const meshes=[];obj.traverse(o=>{if(o.isMesh&&o.geometry?.attributes.position)meshes.push(o);});const pos=[],col=[];for(const m of meshes){let sampler=new MeshSurfaceSampler(m).build(),v=new THREE.Vector3();const n=Math.ceil(count/meshes.length);for(let i=0;i<n;i++){sampler.sample(v);v.applyMatrix4(m.matrixWorld);pos.push(v.x,v.y,v.z);if(color!==null){const c=new THREE.Color(color);col.push(c.r,c.g,c.b);}else col.push(.72+Math.random()*.25,.49+Math.random()*.24,.19+Math.random()*.15);}}const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));return new THREE.Points(geo,new THREE.PointsMaterial({size:.022,vertexColors:true,transparent:true,opacity:0,depthWrite:false}));}
function normalizeSurface(object,item,height=2.8){
 const bounds=item.surfaceBounds;
 if(!bounds?.center||!bounds?.size)return normalizeModel(object,height);
 const root=new THREE.Group();object.position.sub(new THREE.Vector3(...bounds.center));root.add(object);root.scale.setScalar(height/(bounds.size[1]||1));return root;
}
async function surfacePoints(item){
 const response=await fetch(item.colorPointsUrl||item.pointsUrl);if(!response.ok)throw new Error('Surface samples unavailable');
 const data=await response.json(),geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(data.positions,3));
 if(data.colors)geo.setAttribute('color',new THREE.Float32BufferAttribute(data.colors,3));
 const raw=new THREE.Points(geo,new THREE.PointsMaterial({vertexColors:!!data.colors,color:data.colors?0xffffff:0xe8e8e8,size:.014,transparent:true,opacity:1,depthWrite:false}));
 const colourBlend={value:1},plaster={value:new THREE.Color(0xe8e8e8)};
 raw.material.onBeforeCompile=shader=>{shader.uniforms.uArchivePointBlend=colourBlend;shader.uniforms.uArchivePointPlaster=plaster;shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float uArchivePointBlend;\nuniform vec3 uArchivePointPlaster;').replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb=mix(uArchivePointPlaster,diffuseColor.rgb,uArchivePointBlend);');};
 raw.material.customProgramCacheKey=()=> 'archive-points-r180-blend-v1';raw.userData.colourBlend=colourBlend;
 raw.userData.restPositions=geo.attributes.position.array.slice();
 const root=normalizeSurface(raw,item);root.userData.surfacePoints=raw;return root;
}
function setSurfaceOpacity(root,opacity){root.traverse(o=>{if(!o.material)return;for(const m of Array.isArray(o.material)?o.material:[o.material]){const transparent=opacity<.999;if(m.transparent!==transparent){m.transparent=transparent;m.needsUpdate=true;}m.opacity=opacity;m.depthWrite=opacity>.99;}});root.visible=opacity>.005;}
function animateSurfacePoints(root,time){const raw=root.userData.surfacePoints;if(!raw||reduceMotion)return;const position=raw.geometry.attributes.position,rest=raw.userData.restPositions;
 for(let i=0;i<position.count;i++){const j=i*3;position.array[j]=rest[j]+Math.sin(time*.8+rest[j+1]*5+i*.13)*.012;position.array[j+1]=rest[j+1]+Math.sin(time*.7+rest[j]*4+i*.17)*.009;position.array[j+2]=rest[j+2]+Math.cos(time*.9+rest[j+1]*4+i*.11)*.012;}position.needsUpdate=true;
}
export function createTrophyView(container){
 const view=setup(container,{camera:[4,2.5,7.5],target:[0,.05,0]});view.controls.enablePan=false;view.controls.minDistance=4;view.controls.maxDistance=11;
 view.renderer.toneMappingExposure=.95;view.scene.environmentIntensity=.8;view.scene.traverse(o=>{if(o.isLight){o.color.set(0xffffff);o.intensity*=.65;}});
 const reflection=createTrophyReflections(view.renderer);
 const group=new THREE.Group();view.scene.add(group);let baseRotation=0,dragging=false;
 view.controls.addEventListener('start',()=>dragging=true);view.controls.addEventListener('end',()=>dragging=false);
 trophy(reflection.texture).then(obj=>{if(view.isDisposed()){disposeObject(obj);return;}group.add(obj);}).catch(()=>{container.insertAdjacentHTML('beforeend','<span class="object-bottom">Trophy model is not ready yet</span>');});
 const dust=particles(650,2.8,4.3,0x9c7a35,.012);dust.position.y=-2;view.scene.add(dust);
 const ringGeo=new THREE.RingGeometry(1.8,1.805,120);const ring=new THREE.Mesh(ringGeo,new THREE.MeshBasicMaterial({color:0xa28c60,transparent:true,opacity:.25,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.y=-1.7;view.scene.add(ring);
 view.frames.push(t=>{if(!reduceMotion){if(!dragging)baseRotation+=.0008;group.rotation.y=baseRotation;dust.rotation.y=t*.025;}});
 return{...view,dispose(){view.dispose();reflection.dispose();}};
}
export function createMiniSculptureView(container,item){
 const view=setup(container,{camera:[.1,.08,5.8],target:[0,0,0]});
 view.controls.enabled=false;view.cam.zoom=1.5;view.cam.updateProjectionMatrix();view.renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
 view.renderer.toneMappingExposure=.95;view.scene.environmentIntensity=.7;
 view.scene.traverse(o=>{if(o.isLight){o.color.set(0xffffff);o.intensity*=.5;}});
 loader.loadAsync(item.texturedMuseumUrl||item.texturedUrl||item.sculptureUrl).then(gltf=>{
  if(view.isDisposed()){disposeObject(gltf.scene);return;}
  const model=normalizeSurface(gltf.scene,item,2.8);view.scene.add(model);view.frameObject(model);
  container.dataset.ready='true';
  view.frames.push(t=>{if(!reduceMotion)model.rotation.y=Math.sin(t*.25)*.16;});
 }).catch(()=>{container.dataset.ready='fallback';});
 return view;
}
function labelSprite(text,sub='',width=3){const canvas=document.createElement('canvas');canvas.width=768;canvas.height=180;let c=canvas.getContext('2d');c.clearRect(0,0,768,180);c.textAlign='center';c.fillStyle='#e4d5a9';c.font='40px Arial';c.fillText(text,384,65);c.fillStyle='#9b947f';c.font='25px Consolas';c.fillText(sub,384,112);const tex=new THREE.CanvasTexture(canvas);const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false}));sprite.scale.set(width,width*180/768,1);return sprite;}
function cloudArchitecture(scene,{railOnly=false}={}){
 let positions=[],colors=[];const push=(x,y,z,c=.6)=>{positions.push(x,y,z);colors.push(c*.85,c*.78,c*.57);};
 if(!railOnly)for(let i=0;i<19000;i++){let angle=Math.random()*Math.PI*2,r=Math.sqrt(Math.random())*49;push(Math.cos(angle)*r,-.08,Math.sin(angle)*r,.28+Math.random()*.3);}
 for(let k=0;k<48;k++){let a=k/48*Math.PI*2;for(let j=0;j<700;j++){let b=Math.random()*Math.PI*2,y=Math.random()*12,rad=.45+Math.random()*.05;push(Math.cos(a)*46+Math.cos(b)*rad,y,Math.sin(a)*46+Math.sin(b)*rad,.3+Math.random()*.45);}for(let j=0;j<180;j++){let aa=a+Math.random()*Math.PI/24;push(Math.cos(aa)*46,11.5+Math.random()*.6,Math.sin(aa)*46,.6);}}
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));const cloud=new THREE.Points(geometry,new THREE.PointsMaterial({vertexColors:true,size:.065,transparent:true,opacity:.6,depthWrite:false}));scene.add(cloud);
 if(!railOnly)for(let d=0;d<8;d++){let pts=[];const r=7+d*5;for(let i=0;i<=240;i++){let a=i/240*Math.PI*2;pts.push(new THREE.Vector3(Math.cos(a)*r,.02,Math.sin(a)*r));}let line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:0x64573d,transparent:true,opacity:.45}));scene.add(line);const txt=labelSprite(`${1950+d*10}s`,'',3);txt.position.set(0,.15,r-1.5);scene.add(txt);}
}
export function createMuseumView(container,players,sculptures,onSelect){
 const view=setup(container,{dark:true,camera:[36,27,48],target:[0,1.5,0]});view.renderer.toneMappingExposure=.95;view.scene.environmentIntensity=.5;view.scene.traverse(o=>{if(o.isLight){o.intensity*=.48;o.color.set(0xffffff);}});view.scene.fog=new THREE.FogExp2(0x080b0c,.008);view.controls.maxDistance=100;view.controls.minDistance=3;
 const trophyReflection=createTrophyReflections(view.renderer);
 container.dataset.exhibitPhase='plaster';cloudArchitecture(view.scene);const exhibits=[],pickables=[];let selection={playerId:null,phase:'plaster'},decade='all',focusGoal=null,disposed=false;const status={loaded:0,total:players.length};
 const centre=new THREE.Group();const plinth=createCrystalPedestal({reflection:trophyReflection.texture});centre.add(plinth);view.scene.add(centre);
 trophy(trophyReflection.texture).then(obj=>{if(disposed){disposeObject(obj);return;}obj.position.y=2.5;centre.add(obj);const pts=sampleObject(obj,20000);pts.position.y=0;centre.add(pts);const basePoints=sampleObject(plinth,6500,0x999999);centre.add(basePoints);exhibits.push({group:centre,solid:obj,points:pts,decade:'all',dissolve:0,bases:[plinth],basePoints});}).catch(()=>{});
 const title=labelSprite('THE GOLDEN ARCHIVE','THE CENTRE OF MEMORY',5);title.position.set(0,5,0);view.scene.add(title);
 const groups=new Map();players.forEach(p=>{const d=Math.floor(p.years[0]/10)*10;if(!groups.has(d))groups.set(d,[]);groups.get(d).push(p);});
 for(const [d,list] of groups){list.forEach((player,i)=>{
  const r=7+(d-1950)/10*5,a=(i/list.length)*Math.PI*2+(d-1950)*.031;const x=Math.sin(a)*r,z=Math.cos(a)*r;const group=createCrystalPedestal({player,reflection:trophyReflection.texture}),bases=[...group.children],basePoints=sampleObject(group,2400,0x999999);group.add(basePoints);group.position.set(x,0,z);group.rotation.y=a;view.scene.add(group);
  const figure=new THREE.Group();figure.rotation.y=exhibitFacing(i,d);group.add(figure);
  const hit=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial({visible:false}));hit.scale.set(2,3.1,.5);hit.position.y=2;hit.userData.player=player;hit.userData.exhibitGroup=group;figure.add(hit);pickables.push(hit);
  const entry={group,figure,bases,basePoints,solid:null,points:null,decade:d,player,blend:null,colour:0,dissolve:0};exhibits.push(entry);
  const item=sculptures.items?.[player.id];
  if(item?.sculptureUrl){
   loader.loadAsync(item.texturedMuseumUrl||item.museumUrl||item.sculptureUrl).then(gltf=>{if(disposed){disposeObject(gltf.scene);return;}const obj=normalizeSurface(gltf.scene,item);entry.blend=createSurfaceBlend(THREE,obj);obj.position.y=2.1;entry.bounds=exhibitBounds(obj);hit.position.copy(entry.bounds.center);hit.scale.copy(entry.bounds.size).addScalar(.12);figure.add(obj);entry.solid=obj;status.loaded++;if(!(item.colorPointsUrl||item.pointsUrl)){const points=sampleObject(obj,24000,0xe8e8e8);figure.add(points);entry.points=points;}applyMode();}).catch(error=>console.error('Exhibit load failed',player.id,error));
   if(item.colorPointsUrl||item.pointsUrl)surfacePoints(item).then(points=>{if(disposed){disposeObject(points);return;}points.position.y=2.1;figure.add(points);entry.points=points;applyMode();}).catch(console.error);
  }else{const pending=labelSprite('ACTION STUDY PENDING','Awaiting source / reconstruction',2.3);pending.position.set(0,1.8,0);group.add(pending);}
 });}
 function applyMode(){for(const e of exhibits)e.group.visible=decade==='all'||e.decade==='all'||e.decade===Number(decade);}
 function focusPosition(entry,distance){
  const target=entry.group.position.clone().add(new THREE.Vector3(0,1.8,0)),radial=new THREE.Vector3(Math.sin(entry.group.rotation.y+entry.figure.rotation.y),0,Math.cos(entry.group.rotation.y+entry.figure.rotation.y));let best=null,bestScore=Infinity;
  for(const angle of [0,.35,-.35,.7,-.7,1.05,-1.05,1.4,-1.4]){
   const camera=entry.group.position.clone().addScaledVector(radial.clone().applyAxisAngle(new THREE.Vector3(0,1,0),angle),distance).add(new THREE.Vector3(0,2.6,0));
   const direction=target.clone().sub(camera),length=direction.length();direction.normalize();let score=Math.abs(angle)*.15;
   for(const other of exhibits){if(other===entry||!other.group.visible)continue;const center=other.group.position.clone().add(new THREE.Vector3(0,other.player?2.1:2.5,0)),delta=center.sub(camera),along=delta.dot(direction);if(along<-.5||along>length-.5)continue;const radius=other.player?(other.bounds?.radius||1.8):2.4,side=delta.addScaledVector(direction,-along).length(),clearance=radius+.75-side;if(clearance>0)score+=clearance*20/Math.max(1,along);}
   if(score<bestScore){bestScore=score;best=camera;}
  }
  return{target,camera:best};
 }
 view.frames.push(t=>{let visibleSolids=0,visibleClouds=0;for(const e of exhibits){
  const {colour,dissolve}=exhibitAppearance(selection,e.player?.id),selected=e.player?.id===selection.playerId;
  e.colour=reduceMotion?colour:THREE.MathUtils.lerp(e.colour||0,colour,.11);
  e.dissolve=reduceMotion?dissolve:THREE.MathUtils.lerp(e.dissolve||0,dissolve,.085);
  e.blend?.set(e.colour);
  if(e.solid)setSurfaceOpacity(e.solid,1-e.dissolve);
  for(const base of e.bases||[])setSurfaceOpacity(base,1-e.dissolve);
  if(e.basePoints)setSurfaceOpacity(e.basePoints,e.dissolve);
  if(e.points){setSurfaceOpacity(e.points,e.dissolve);const pointBlend=e.points.userData.surfacePoints?.userData.colourBlend;if(pointBlend)pointBlend.value=e.colour;if(selected&&e.dissolve>.01)animateSurfacePoints(e.points,t);}
  if(e.player&&e.group.visible){if(e.solid?.visible)visibleSolids++;if(e.points?.visible)visibleClouds++;}
 }container.dataset.solidFigures=visibleSolids;container.dataset.particleFigures=visibleClouds;
 if(!reduceMotion)centre.rotation.y=Math.sin(t*.08)*.08;if(focusGoal){view.cam.position.lerp(focusGoal.camera,.06);view.controls.target.lerp(focusGoal.target,.06);if(view.cam.position.distanceTo(focusGoal.camera)<.08)focusGoal=null;}});
 let down=null;const onDown=e=>down=[e.clientX,e.clientY],onUp=e=>{if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;const rect=view.renderer.domElement.getBoundingClientRect(),mouse=new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1),ray=new THREE.Raycaster();ray.setFromCamera(mouse,view.cam);const intersections=ray.intersectObjects(pickables).filter(h=>h.object.userData.exhibitGroup?.visible);if(intersections[0])select(intersections[0].object.userData.player.id);};view.renderer.domElement.addEventListener('pointerdown',onDown);view.renderer.domElement.addEventListener('pointerup',onUp);
 function select(id){const e=exhibits.find(e=>e.player?.id===id);if(!e)return;if(decade!=='all'&&e.decade!==Number(decade)){decade='all';applyMode();}const distance=e.bounds?Math.max(6.6,frameDistance(e.bounds.radius,view.cam.fov,view.cam.aspect)):6.6;focusGoal=focusPosition(e,distance);selection=nextExhibitSelection(selection,id);container.dataset.activePlayer=id;container.dataset.exhibitPhase=selection.phase;onSelect?.(e.player,selection.phase);}
 const keys=new Set();const keydown=e=>{if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)||document.querySelector('dialog[open]'))return;if(['w','a','s','d','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){keys.add(e.key);e.preventDefault();focusGoal=null;}},keyup=e=>keys.delete(e.key);window.addEventListener('keydown',keydown);window.addEventListener('keyup',keyup);view.controls.addEventListener('start',()=>focusGoal=null);
 view.frames.push(()=>{if(!keys.size)return;const f=view.controls.target.clone().sub(view.cam.position);f.y=0;f.normalize();const right=new THREE.Vector3().crossVectors(f,new THREE.Vector3(0,1,0));const move=new THREE.Vector3();if(keys.has('w')||keys.has('ArrowUp'))move.add(f);if(keys.has('s')||keys.has('ArrowDown'))move.sub(f);if(keys.has('a')||keys.has('ArrowLeft'))move.sub(right);if(keys.has('d')||keys.has('ArrowRight'))move.add(right);move.multiplyScalar(.15);view.cam.position.add(move);view.controls.target.add(move);});
 return{...view,status,select,setMode:value=>{if(!selection.playerId)return;selection.phase=value==='points'?'particles':'colour';container.dataset.exhibitPhase=selection.phase;onSelect?.(players.find(p=>p.id===selection.playerId),selection.phase);},setDecade:value=>{decade=value;const selected=exhibits.find(e=>e.player?.id===selection.playerId);if(selected&&decade!=='all'&&selected.decade!==Number(decade)){selection=nextExhibitSelection(selection,null);delete container.dataset.activePlayer;container.dataset.exhibitPhase='plaster';focusGoal=null;onSelect?.(null,'plaster');}applyMode();},reset:()=>{selection=nextExhibitSelection(selection,null);delete container.dataset.activePlayer;container.dataset.exhibitPhase='plaster';onSelect?.(null,'plaster');decade='all';focusGoal={camera:new THREE.Vector3(36,27,48),target:new THREE.Vector3(0,1.5,0)};applyMode();},dispose:()=>{disposed=true;exhibits.forEach(e=>e.blend?.dispose());window.removeEventListener('keydown',keydown);window.removeEventListener('keyup',keyup);view.renderer.domElement.removeEventListener('pointerdown',onDown);view.renderer.domElement.removeEventListener('pointerup',onUp);view.dispose();trophyReflection.dispose();}};
}
export function createReliefView(container,item,{mode='solid'}={}){
 const view=setup(container,{dark:true,camera:[.6,.25,4.8],target:[0,0,0],tightFraming:true});view.controls.enablePan=false;
 let solid,points,blendController,disposed=false,targetBlend=0,blend=0;
 let motionSolid,motionPoints,motionBlend,motionRig,pointRig,motionFrameProxy,motionSpec,motionLoading=null,motionIndex=null,motionStart=null,motionTime=0;
 const source=item.texturedUrl||item.reliefUrl;
 if(item.material==='plaster'){view.renderer.toneMappingExposure=1.05;view.scene.environmentIntensity=.6;view.scene.traverse(o=>{if(o.isLight){o.intensity*=.55;o.color.set(0xffffff);}});}
 function visibility(){
  if(solid)solid.visible=mode==='solid'&&!(motionIndex!==null&&motionSolid);
  if(motionSolid)motionSolid.visible=mode==='solid'&&motionIndex!==null;
  if(points)points.visible=mode==='points'&&!(motionIndex!==null&&motionPoints);
  if(motionPoints)motionPoints.visible=mode==='points'&&motionIndex!==null;
  container.dataset.motionRestPose=motionIndex===null?'original':'T-pose';
 }
 const load=source?.toLowerCase().endsWith('.ply')?new Promise((resolve,reject)=>new PLYLoader().load(source,geometry=>{geometry.computeVertexNormals();resolve(geometry.index?new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:!!geometry.attributes.color,color:geometry.attributes.color?0xffffff:gold,side:THREE.DoubleSide})):new THREE.Points(geometry,new THREE.PointsMaterial({size:.012,vertexColors:!!geometry.attributes.color,color:0xffffff})));},undefined,reject)):loader.loadAsync(source).then(g=>g.scene);
 load.then(object=>{if(disposed){disposeObject(object);return;}solid=normalizeSurface(object,item);if(item.material==='plaster')blendController=createSurfaceBlend(THREE,solid,{initial:blend});view.scene.add(solid);view.frameObject(motionIndex!==null&&motionFrameProxy?motionFrameProxy:solid);if(!(item.colorPointsUrl||item.pointsUrl)){points=sampleObject(solid,26000,item.material==='plaster'?0xe8e8e8:null);points.material.opacity=1;view.scene.add(points);}visibility();}).catch(error=>{console.error(error);if(!disposed)container.insertAdjacentHTML('beforeend','<div class="empty">The model could not be loaded.</div>');});
 if(item.colorPointsUrl||item.pointsUrl)surfacePoints(item).then(object=>{if(disposed){disposeObject(object);return;}points=object;points.userData.surfacePoints.userData.colourBlend.value=blend;view.scene.add(points);visibility();}).catch(console.error);
 function frameMotion(){
  if(!motionSpec||motionIndex===null)return;
  const key=motionSpec.actions[motionIndex],b=motionSpec.actionBounds?.[key]||motionSpec.motionBounds;
  if(!b?.min||!b?.max)return;
  if(motionFrameProxy)disposeObject(motionFrameProxy);
  const min=new THREE.Vector3(...b.min),max=new THREE.Vector3(...b.max),size=max.clone().sub(min),proxy=new THREE.Mesh(new THREE.BoxGeometry(size.x,size.y,size.z),new THREE.MeshBasicMaterial());
  proxy.position.copy(min.add(max).multiplyScalar(.5));motionFrameProxy=normalizeSurface(proxy,motionSpec);view.frameObject(motionFrameProxy);
 }
 async function prepareMotion(){
  if(motionLoading)return motionLoading;
  motionLoading=(async()=>{
   await loadMotionLibrary();const spec=await loadNeutralRig(item.playerId);
   const[gltf,cloud]=await Promise.all([loader.loadAsync(spec.neutralUrl),surfacePoints(spec)]);
   if(disposed){disposeObject(gltf.scene);disposeObject(cloud);return;}
   motionSolid=normalizeSurface(gltf.scene,spec);motionPoints=cloud;motionSolid.visible=false;motionPoints.visible=false;view.scene.add(motionSolid,motionPoints);
   motionRig=await createNeutralMotionRig(motionSolid,spec,{kind:'mesh'});
   if(disposed){motionRig.dispose();return;}
   motionBlend=createSurfaceBlend(THREE,motionSolid,{initial:blend});
   pointRig=await createNeutralMotionRig(motionPoints,spec,{kind:'points'});
   if(disposed){pointRig.dispose();return;}
   motionSpec=spec;
   visibility();
  })().catch(error=>{motionLoading=null;motionRig?.dispose();pointRig?.dispose();motionBlend?.dispose();for(const object of[motionSolid,motionPoints])if(object){object.removeFromParent();disposeObject(object);}motionSolid=motionPoints=motionRig=pointRig=motionBlend=null;visibility();throw error;});
  return motionLoading;
 }
 view.frames.push(t=>{
  motionTime=t;blend=reduceMotion?targetBlend:THREE.MathUtils.lerp(blend,targetBlend,.16);blendController?.set(blend);motionBlend?.set(blend);
  for(const cloud of[points,motionPoints]){const uniform=cloud?.userData.surfacePoints?.userData.colourBlend;if(uniform)uniform.value=blend;}
  if(motionIndex!==null&&motionRig){if(motionStart===null)motionStart=t;const time=t-motionStart;motionRig.update(time,motionIndex,1);if(motionPoints?.visible)pointRig?.update(time,motionIndex,1);}
  else if(points?.visible)animateSurfacePoints(points,t);
 });
 return{...view,setBlend:value=>targetBlend=THREE.MathUtils.clamp(Number(value)||0,0,1),setMode:value=>{mode=value;visibility();},
  async setMotion(index){motionIndex=index===null?null:Math.max(0,Math.min(2,Number(index)||0));motionStart=null;if(motionIndex===null){motionRig?.reset();pointRig?.reset();if(solid)view.frameObject(solid);visibility();return;}await prepareMotion();frameMotion();visibility();},
  getMotionState:()=>({index:motionIndex,ready:!!motionRig,time:motionStart===null?0:motionTime-motionStart,restPose:motionIndex===null?'original':'T-pose'}),
  dispose:()=>{disposed=true;motionRig?.dispose();pointRig?.dispose();motionBlend?.dispose();if(motionFrameProxy)disposeObject(motionFrameProxy);blendController?.dispose();view.dispose();}};
}
// Shared rendering primitives; the original Layer 1 museum remains its own view.
export {setup as setupMotionView,trophy as loadMotionTrophy,cloudArchitecture,normalizeSurface,surfacePoints,labelSprite,disposeObject};

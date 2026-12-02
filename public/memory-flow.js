import * as THREE from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {sampleFootballFlight,sampleFootballRotation} from './source-football.js';

// One batched field, rather than one particle system / draw call per person.
// Ribbons trace the animated hands and feet. Their colours meet between voices.
const JOINTS=19, SAMPLES=34, EMITTERS=[4,8,12,15,18], TAU=Math.PI*2;
const mix=(a,b,t)=>a+(b-a)*t;
const fract=x=>x-Math.floor(x);
const hash=n=>fract(Math.sin(n*127.1+311.7)*43758.5453);
const parents=[-1,0,1,2,3,2,5,6,7,2,9,10,11,0,13,14,0,16,17];
const v0=new THREE.Vector3(),v1=new THREE.Vector3(),v2=new THREE.Vector3(),v3=new THREE.Vector3(),side=new THREE.Vector3(),direction=new THREE.Vector3();
const matrix=new THREE.Matrix4(),quat=new THREE.Quaternion(),scale=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);

export function createMemoryFlow(view,entries,{postprocessing=true}={}){
 const people=[...entries.values()],count=people.length,root=new THREE.Group();root.name='Living memory / sound and motion';view.scene.add(root);
 const colours=people.map(e=>new THREE.Color(e.colour)),colourB=colours.map((c,i)=>c.clone().lerp(colours[(i+3)%count],.65));
 const history=people.map(()=>({frames:[],last:-1}));
 const jointData=new Float32Array(JOINTS*count*4),texture=new THREE.DataTexture(jointData,JOINTS,count,THREE.RGBAFormat,THREE.FloatType);texture.needsUpdate=true;
 const core=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,6),new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.92,depthWrite:false}),count*18);core.instanceMatrix.setUsage(THREE.DynamicDrawUsage);core.frustumCulled=false;root.add(core);
 const dotCore=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.9,depthWrite:false}),count*JOINTS);dotCore.instanceMatrix.setUsage(THREE.DynamicDrawUsage);dotCore.frustumCulled=false;root.add(dotCore);
 const footballs=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),new THREE.MeshBasicMaterial({vertexColors:false,wireframe:true,transparent:true,opacity:.85,depthWrite:false,blending:THREE.AdditiveBlending}),count);footballs.name='Original football energy';footballs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);footballs.frustumCulled=false;root.add(footballs);
 const ballPlans=new Map();

 const maxVertices=(count*EMITTERS.length*SAMPLES+count*4*45)*6,positions=new Float32Array(maxVertices*3),rgba=new Float32Array(maxVertices*4);
 const ribbonGeo=new THREE.BufferGeometry();ribbonGeo.setAttribute('position',new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));ribbonGeo.setAttribute('flowColour',new THREE.BufferAttribute(rgba,4).setUsage(THREE.DynamicDrawUsage));
 const ribbonMaterial=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,
  vertexShader:`attribute vec4 flowColour; varying vec4 vColour; void main(){vColour=flowColour;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec4 vColour;void main(){gl_FragColor=vColour;#include <tonemapping_fragment>\n#include <colorspace_fragment>}`.replace(';#',';\n#')});
 const ribbons=new THREE.Mesh(ribbonGeo,ribbonMaterial);ribbons.frustumCulled=false;root.add(ribbons);
 const uniforms={uTime:{value:0},uEnergy:{value:0},uIntensity:{value:0},uJoints:{value:texture},uRows:{value:count},uHeight:{value:800}};
 const particleCount=count*240,particleGeo=new THREE.BufferGeometry(),seeds=new Float32Array(particleCount*4),pc=new Float32Array(particleCount*3),pb=new Float32Array(particleCount*3);
 for(let i=0;i<particleCount;i++){const row=Math.floor(i/240);seeds.set([row,hash(i+1),hash(i+735),hash(i+3471)],i*4);colours[row].toArray(pc,i*3);colourB[row].toArray(pb,i*3);}
 particleGeo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(particleCount*3),3));particleGeo.setAttribute('aSeed',new THREE.BufferAttribute(seeds,4));particleGeo.setAttribute('aColour',new THREE.BufferAttribute(pc,3));particleGeo.setAttribute('bColour',new THREE.BufferAttribute(pb,3));
 const particleMaterial=new THREE.ShaderMaterial({uniforms,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
  vertexShader:`attribute vec4 aSeed;attribute vec3 aColour;attribute vec3 bColour;uniform sampler2D uJoints;uniform float uRows,uTime,uEnergy,uIntensity,uHeight;varying vec3 vColour;varying float vAlpha;
  void main(){float joint=floor(aSeed.y*19.);vec4 anchor=texture2D(uJoints,vec2((joint+.5)/19.,(aSeed.x+.5)/uRows));float life=fract(uTime*(.12+aSeed.z*.09)+aSeed.w);float angle=aSeed.z*6.283185+uTime*(.6+aSeed.y*.8)+life*5.;float radius=(.1+life*life*(1.1+uIntensity*1.8))*(.35+aSeed.y);vec3 swirl=vec3(cos(angle),sin(angle*1.7)*.35,sin(angle))*radius;swirl.y+=life*2.2;vec4 mv=modelViewMatrix*vec4(anchor.xyz+swirl,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp((.065+aSeed.z*.075)*(1.+uEnergy*.5)*uHeight/max(1.,-mv.z),1.2,12.);vAlpha=anchor.w*sin(life*3.14159)*(.3+.55*aSeed.z);vColour=mix(aColour,bColour,life)*1.6;}`,
  fragmentShader:`varying vec3 vColour;varying float vAlpha;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;float glow=pow(1.-d,2.);gl_FragColor=vec4(vColour,glow*vAlpha);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>}`});
 const sparks=new THREE.Points(particleGeo,particleMaterial);sparks.frustumCulled=false;root.add(sparks);

 // Instanced floor ripples have soft interference edges, never a solid disc.
 const rippleGeo=new THREE.InstancedBufferGeometry();rippleGeo.index=new THREE.PlaneGeometry(2,2).index;const plane=new THREE.PlaneGeometry(2,2);rippleGeo.setAttribute('position',plane.attributes.position);rippleGeo.setAttribute('uv',plane.attributes.uv);
 const centres=new Float32Array(count*4),rc=new Float32Array(count*3),bc=new Float32Array(count*3);
 people.forEach((e,i)=>{centres.set([e.x,.035,e.z,0],i*4);colours[i].toArray(rc,i*3);colourB[i].toArray(bc,i*3);});rippleGeo.setAttribute('aCentre',new THREE.InstancedBufferAttribute(centres,4).setUsage(THREE.DynamicDrawUsage));rippleGeo.setAttribute('aColour',new THREE.InstancedBufferAttribute(rc,3));rippleGeo.setAttribute('bColour',new THREE.InstancedBufferAttribute(bc,3));rippleGeo.instanceCount=count;
 const rippleMaterial=new THREE.ShaderMaterial({uniforms,transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,
  vertexShader:`attribute vec4 aCentre;attribute vec3 aColour,bColour;uniform float uIntensity;varying vec2 vUv;varying vec3 vA,vB;varying float vActive,vSeed;void main(){vUv=uv*2.-1.;vA=aColour;vB=bColour;vActive=aCentre.w;vSeed=aCentre.x*.17+aCentre.z*.23;float s=3.5+uIntensity*3.8;gl_Position=projectionMatrix*modelViewMatrix*vec4(aCentre.xyz+vec3(position.x*s,0.,position.y*s),1.);}`,
  fragmentShader:`uniform float uTime,uEnergy;varying vec2 vUv;varying vec3 vA,vB;varying float vActive,vSeed;void main(){float r=length(vUv);if(r>1.)discard;float theta=atan(vUv.y,vUv.x);float distortion=.045*sin(theta*4.+uTime*.8+vSeed)+.025*sin(theta*7.-uTime*.6);float phase=fract((r+distortion)*3.-uTime*.24+vSeed);float ring=exp(-pow((phase-.5)*19.,2.));float fade=pow(1.-r,1.4)*smoothstep(.02,.18,r);gl_FragColor=vec4(mix(vA,vB,.5+.5*sin(theta+uTime*.3))*1.25,ring*fade*vActive*(.2+uEnergy*.2));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>}`});
 const ripples=new THREE.Mesh(rippleGeo,rippleMaterial);ripples.frustumCulled=false;root.add(ripples);

 // Spherical bubbles, lit at the rim, float through the brushwork.
 const bubbleCount=count*5,bubbleGeo=new THREE.SphereGeometry(1,10,7);
 const bubbleMaterial=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms,
  vertexShader:`varying vec3 vNormal,vEye,vColour;void main(){vec4 mv=modelViewMatrix*instanceMatrix*vec4(position,1.);vNormal=normalize(normalMatrix*mat3(instanceMatrix)*normal);vEye=normalize(-mv.xyz);vColour=instanceColor;gl_Position=projectionMatrix*mv;}`,
  fragmentShader:`varying vec3 vNormal,vEye,vColour;void main(){float rim=pow(1.-abs(dot(normalize(vNormal),normalize(vEye))),3.);float highlight=pow(max(0.,dot(normalize(vNormal),normalize(vec3(-.6,.8,.5)))),28.);gl_FragColor=vec4(vColour*1.3+highlight*.4,rim*.32+highlight*.2);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>}`});
 const bubbles=new THREE.InstancedMesh(bubbleGeo,bubbleMaterial,bubbleCount);bubbles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);bubbles.frustumCulled=false;root.add(bubbles);
 for(let i=0;i<bubbleCount;i++)bubbles.setColorAt(i,colours[Math.floor(i/5)]);

 const oldBackground=view.scene.background;view.scene.background=new THREE.Color(0x010203);let bloom=null;
 if(postprocessing){const composer=new EffectComposer(view.renderer);composer.setPixelRatio(1);composer.addPass(new RenderPass(view.scene,view.cam));bloom=new UnrealBloomPass(new THREE.Vector2(800,600),.62,.62,.65);composer.addPass(bloom);const output=new OutputPass();composer.addPass(output);
 view.setRenderEffect({render:()=>composer.render(),setSize:(w,h)=>{composer.setSize(w,h);uniforms.uHeight.value=h;},dispose:()=>{bloom.dispose();output.dispose();composer.dispose();}});}
 let currentKey='',links=[],vertices=0,disposed=false;
 // Write directly into the batched buffers: no temporary vectors, colours or
 // six per-vertex arrays for every ribbon segment on every animation frame.
 const put=(x,y,z,r,g,b,a)=>{let o=vertices*3;positions[o]=x;positions[o+1]=y;positions[o+2]=z;o=vertices*4;rgba[o]=r;rgba[o+1]=g;rgba[o+2]=b;rgba[o+3]=a;vertices++;};
 function ribbon(path,width,cA,cB,opacity){
  for(let j=0;j<path.length-1;j++){
   const a=path[j],b=path[j+1],u=j/(path.length-1),next=(j+1)/(path.length-1);direction.subVectors(b,a);v0.subVectors(view.cam.position,a);side.crossVectors(direction,v0).normalize().multiplyScalar(width*Math.sin((.06+u*.88)*Math.PI));
   const ax0=a.x+side.x,ay0=a.y+side.y,az0=a.z+side.z,ax1=a.x-side.x,ay1=a.y-side.y,az1=a.z-side.z,bx0=b.x+side.x,by0=b.y+side.y,bz0=b.z+side.z,bx1=b.x-side.x,by1=b.y-side.y,bz1=b.z-side.z;
   const ar=mix(cA.r,cB.r,u),ag=mix(cA.g,cB.g,u),ab=mix(cA.b,cB.b,u),br=mix(cA.r,cB.r,next),bg=mix(cA.g,cB.g,next),bb=mix(cA.b,cB.b,next),alphaA=opacity*Math.sin(u*Math.PI),alphaB=opacity*Math.sin(next*Math.PI);
   put(ax0,ay0,az0,ar,ag,ab,alphaA);put(ax1,ay1,az1,ar,ag,ab,alphaA);put(bx0,by0,bz0,br,bg,bb,alphaB);put(ax1,ay1,az1,ar,ag,ab,alphaA);put(bx1,by1,bz1,br,bg,bb,alphaB);put(bx0,by0,bz0,br,bg,bb,alphaB);
  }
 }
 function reset(){currentKey='';links=[];history.forEach(h=>{h.frames=[];h.last=-1;});jointData.fill(0);texture.needsUpdate=true;centres.forEach((v,i)=>{if(i%4===3)centres[i]=0;});rippleGeo.attributes.aCentre.needsUpdate=true;root.visible=false;ribbonGeo.setDrawRange(0,0);core.count=dotCore.count=bubbles.count=footballs.count=0;}
 reset();
 return{
  update(time,activeIds,intensity,energy){
   if(disposed)return;if(!activeIds.length){if(root.visible)reset();return;}root.visible=true;
   const active=new Set(activeIds),key=activeIds.join('|');
   if(key!==currentKey){currentKey=key;links=[];const seen=new Set();for(const id of activeIds){const a=entries.get(id);const closest=activeIds.filter(k=>k!==id).map(k=>entries.get(k)).sort((b,c)=>(a.x-b.x)**2+(a.z-b.z)**2-((a.x-c.x)**2+(a.z-c.z)**2)).slice(0,2);for(const b of closest){const pair=[id,b.id].sort().join('|');if(!seen.has(pair)){seen.add(pair);links.push([people.indexOf(a),people.indexOf(b)]);}}}}
   uniforms.uTime.value=time;uniforms.uEnergy.value=energy;uniforms.uIntensity.value=intensity;if(bloom)bloom.strength=.5+energy*.25;
   let bones=0,dots=0,bubbleIndex=0,ballIndex=0;vertices=0;
   people.forEach((e,i)=>{
    const enabled=active.has(e.id)&&!!e.skeleton;centres[i*4+3]=enabled?1:0;
    if(!enabled){history[i].frames=[];history[i].last=-1;for(let j=0;j<JOINTS;j++)jointData[(i*JOINTS+j)*4+3]=0;return;}
    // Core uses the same validated joints as the sculpture, with no fake scaling.
    const joints=e.skeleton.getJointPositions().map(p=>p.add(new THREE.Vector3(e.x,1.4,e.z)));
    const rig=e.skeleton.profile.rig,sourceBall=rig.sourceFootball;
    if(sourceBall&&e.motionAction){
     if(!ballPlans.has(e.id))ballPlans.set(e.id,Object.fromEntries(Object.entries(sourceBall.actions).map(([key,p])=>[key,{...p,rest:new THREE.Vector3(...p.rest),contact:new THREE.Vector3(...p.contact),direction:new THREE.Vector3(...p.direction)}])));
     const plan=ballPlans.get(e.id)[e.motionAction];if(plan){const size=2.8/rig.surfaceBounds.size[1],p=sampleFootballFlight(plan,e.motionTime||0).sub(new THREE.Vector3(...rig.surfaceBounds.center)).multiplyScalar(size).add(new THREE.Vector3(e.x,1.4,e.z));matrix.compose(p,sampleFootballRotation(plan,e.motionTime||0,sourceBall.radius),scale.setScalar(sourceBall.radius*size));footballs.setMatrixAt(ballIndex,matrix);footballs.setColorAt(ballIndex++,colours[i].clone().multiplyScalar(1.7));}
    }
    joints.forEach((p,j)=>{jointData.set([p.x,p.y,p.z,1],(i*JOINTS+j)*4);const radius=j===4?.095:.045;matrix.compose(p,quat.identity(),scale.setScalar(radius));dotCore.setMatrixAt(dots,matrix);dotCore.setColorAt(dots++,colours[i].clone().lerp(new THREE.Color(0xffffff),.2));if(parents[j]>=0){const a=joints[parents[j]],length=a.distanceTo(p);v0.addVectors(a,p).multiplyScalar(.5);v1.subVectors(p,a).normalize();quat.setFromUnitVectors(up,v1);matrix.compose(v0,quat,scale.set(.026,length,.026));core.setMatrixAt(bones,matrix);core.setColorAt(bones++,colours[i].clone().multiplyScalar(1.35));}});
    const h=history[i];if(time-h.last>.065){h.last=time;h.frames.unshift({time,points:EMITTERS.map(j=>joints[j].clone())});if(h.frames.length>SAMPLES)h.frames.pop();}
    for(let k=0;k<EMITTERS.length;k++){
     const path=h.frames.map((sample,j)=>{const age=time-sample.time,p=sample.points[k].clone(),a=time*.4+i*1.37+k*1.7-age*.85;p.x+=Math.cos(a)*age*(.22+intensity*.23);p.z+=Math.sin(a)*age*(.22+intensity*.23);p.y+=age*.32+Math.sin(age*1.9+i)*age*.1;return p;});
     if(path.length>1)ribbon(path,.08+intensity*.09+energy*.04,colours[i].clone().multiplyScalar(1.6),colourB[i],.5);
    }
    for(let k=0;k<5;k++){const seed=i*5+k,life=fract(time*(.075+hash(seed)*.03)+hash(seed+81)),a=seed*2.4+time*.26,r=.5+life*(1+intensity*1.6);v0.set(e.x+Math.cos(a)*r,.4+life*5.5,e.z+Math.sin(a)*r);const size=(.1+hash(seed+9)*.2)*Math.sin(life*Math.PI);matrix.compose(v0,quat.identity(),scale.setScalar(size));bubbles.setMatrixAt(bubbleIndex,matrix);bubbles.setColorAt(bubbleIndex++,colours[i].clone().lerp(colourB[i],life));}
   });
   links.forEach(([ia,ib],link)=>{
    const a=people[ia],b=people[ib];if(!a.skeleton||!b.skeleton)return;
    const ax=a.x,az=a.z,bx=b.x,bz=b.z,dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz)||1;
    // Arc around the trophy, preserving its empty central breathing space.
    const midX=(ax+bx)/2,midZ=(az+bz)/2,midR=Math.hypot(midX,midZ),avoid=Math.max(0,5-midR),outX=midR>.1?midX/midR:-dz/length,outZ=midR>.1?midZ/midR:dx/length;
    for(let strand=0;strand<2;strand++){const path=[];for(let j=0;j<42;j++){const u=j/41,envelope=Math.sin(u*Math.PI),wave=Math.sin(u*TAU*1.5-time*.65+link*.9+strand*2.4),bend=(wave*(.6+intensity*.75)+strand*.3)*envelope;path.push(new THREE.Vector3(mix(ax,bx,u)-dz/length*bend+outX*avoid*envelope,.8+envelope*(1.1+Math.sin(link)*.4)+wave*.35*envelope,mix(az,bz,u)+dx/length*bend+outZ*avoid*envelope));}ribbon(path,.045+intensity*.055+energy*.025,colours[ia].clone().multiplyScalar(1.6),colours[ib].clone().multiplyScalar(1.6),.22+energy*.15);}
   });
   ribbonGeo.setDrawRange(0,vertices);ribbonGeo.attributes.position.needsUpdate=true;ribbonGeo.attributes.flowColour.needsUpdate=true;texture.needsUpdate=true;rippleGeo.attributes.aCentre.needsUpdate=true;
   for(const [object,n]of[[core,bones],[dotCore,dots],[bubbles,bubbleIndex],[footballs,ballIndex]]){object.count=n;object.instanceMatrix.needsUpdate=true;if(object.instanceColor)object.instanceColor.needsUpdate=true;}
  },reset,
  dispose(){if(disposed)return;disposed=true;view.setRenderEffect(null);view.scene.background=oldBackground;view.scene.remove(root);texture.dispose();root.traverse(o=>{o.geometry?.dispose();if(o.material)o.material.dispose();});plane.dispose();}
 };
}

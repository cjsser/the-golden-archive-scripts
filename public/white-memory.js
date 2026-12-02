import * as THREE from 'three';

// A monochrome architectural record of real joint positions: straight segments,
// with no curved ribbons, simulated ripples, bubbles, coloured particles or bloom.
const PARENTS=[-1,0,1,2,3,2,5,6,7,2,9,10,11,0,13,14,0,16,17];
const EMITTERS=[4,8,12,15,18], SAMPLES=22;
export function createMemoryFlow(view,entries){
 const people=[...entries.values()],root=new THREE.Group();root.name='White motion drawing';view.scene.add(root);
 const capacity=people.length*(18+EMITTERS.length*(SAMPLES-1)+12)*2;
 const positions=new Float32Array(capacity*3),colours=new Float32Array(capacity*3);
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));geometry.setAttribute('color',new THREE.BufferAttribute(colours,3).setUsage(THREE.DynamicDrawUsage));geometry.setDrawRange(0,0);
 const material=new THREE.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.9,depthWrite:false,toneMapped:false});
 const drawing=new THREE.LineSegments(geometry,material);drawing.frustumCulled=false;root.add(drawing);
 const histories=new Map(people.map(e=>[e.id,{frames:[],last:-1}]));let disposed=false,used=0,signature='',links=[];
 const oldBackground=view.scene.background;view.scene.background=new THREE.Color(0x030405);
 function segment(a,b,brightness){if(used+2>capacity)return;for(const p of[a,b]){positions.set([p.x,p.y,p.z],used*3);colours.fill(brightness,used*3,used*3+3);used++;}}
 function reset(){signature='';links=[];for(const h of histories.values()){h.frames=[];h.last=-1;}geometry.setDrawRange(0,0);root.visible=false;}
 reset();
 return{
  update(time,activeIds,intensity){
   if(disposed)return;if(!activeIds.length){reset();return;}root.visible=true;used=0;
   const active=new Set(activeIds),key=activeIds.join('|');
   if(key!==signature){signature=key;links=[];const seen=new Set();for(const id of activeIds){const a=entries.get(id);const nearest=activeIds.filter(k=>k!==id).map(k=>entries.get(k)).sort((b,c)=>(a.x-b.x)**2+(a.z-b.z)**2-((a.x-c.x)**2+(a.z-c.z)**2)).slice(0,2);for(const b of nearest){const pair=[id,b.id].sort().join('|');if(!seen.has(pair)){seen.add(pair);links.push([a,b]);}}}}
   for(const e of people){
    const h=histories.get(e.id);if(!active.has(e.id)||!e.skeleton){h.frames=[];h.last=-1;continue;}
    const joints=e.skeleton.getJointPositions();for(const p of joints){p.x+=e.x;p.y+=1.4;p.z+=e.z;}
    for(let j=0;j<joints.length;j++)if(PARENTS[j]>=0)segment(joints[PARENTS[j]],joints[j],.95);
    if(time-h.last>=.11){h.last=time;h.frames.unshift(EMITTERS.map(j=>joints[j].clone()));if(h.frames.length>SAMPLES)h.frames.pop();}
    for(let i=1;i<h.frames.length;i++)for(let k=0;k<EMITTERS.length;k++)segment(h.frames[i-1][k],h.frames[i][k],.1+.42*(1-i/SAMPLES));
    for(let i=3;i<h.frames.length;i+=6){segment(h.frames[i][1],h.frames[i][2],.13);segment(h.frames[i][3],h.frames[i][4],.13);}
   }
   for(const [a,b]of links){if(!a.skeleton||!b.skeleton)continue;segment({x:a.x,y:.12,z:a.z},{x:b.x,y:.12,z:b.z},.13+intensity*.1);segment({x:a.x,y:1.5,z:a.z},{x:b.x,y:1.5,z:b.z},.055+intensity*.05);}
   geometry.setDrawRange(0,used);geometry.attributes.position.needsUpdate=true;geometry.attributes.color.needsUpdate=true;
  },reset,
  dispose(){if(disposed)return;disposed=true;view.scene.remove(root);view.scene.background=oldBackground;geometry.dispose();material.dispose();}
 };
}

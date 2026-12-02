// Deterministic Layer 2 rehearsal. World-space navigation and possession are
// separate from the skeleton: no limb scaling is used to reach a destination.
import {interactionGroups} from './motion-layout.js';

const TAU=Math.PI*2,STEP=1/60,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const smooth=x=>(x=clamp(x,0,1))*x*(3-2*x);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const angleDelta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
function hash(id){let h=2166136261;for(const c of id)h=Math.imul(h^c.charCodeAt(0),16777619);return(h>>>0)/4294967296;}
function segmentDistance(p,a,b){const dx=b.x-a.x,dz=b.z-a.z,u=clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz||1),0,1);return Math.hypot(p.x-a.x-u*dx,p.z-a.z-u*dz);}

export function createFootballField(positions){
 const actors=new Map(positions.map(p=>[p.id,{id:p.id,home:{x:p.x,z:p.z},x:p.x,z:p.z,vx:0,vz:0,yaw:p.angle||0,radius:1.65,active:false,seed:hash(p.id),speed:0,stride:hash(p.id),distance:0,event:null,held:false,face:null}]));
 let groups=[],activeIds=[],time=0,accumulator=0,passes=0,headers=0,signature='';
 const centreRadius=4.55,boundaryRadius=48;
 function configure(ids){
  const key=ids.join('|');if(key===signature)return;signature=key;activeIds=ids.filter(id=>actors.has(id));
  const selected=new Set(activeIds);
  // A field-size change starts a fresh drill at the curated anchors. This also
  // prevents a newly stationary sculpture appearing in another runner's path.
  for(const a of actors.values()){a.active=selected.has(a.id);a.x=a.home.x;a.z=a.home.z;a.vx=a.vz=a.speed=0;a.event=null;a.held=false;a.face=null;}
  groups=interactionGroups(activeIds,positions).map((members,i)=>({members,owner:members[0],receiver:null,previous:null,phase:'carry',elapsed:0,wait:1+i*.19,turn:0,counts:new Map(members.map(id=>[id,0])),ball:{x:0,y:.23,z:0,spin:0},flight:null}));
  groups.forEach(updateBall);resolve();
 }
 function reset(){configure([]);time=0;accumulator=0;passes=0;headers=0;for(const a of actors.values()){a.stride=a.seed;a.distance=0;}}
 function constrain(a){
  const hx=a.x-a.home.x,hz=a.z-a.home.z,homeDistance=Math.hypot(hx,hz);
  if(homeDistance>6.2){a.x=a.home.x+hx*6.2/homeDistance;a.z=a.home.z+hz*6.2/homeDistance;}
  let r=Math.hypot(a.x,a.z),limit=centreRadius+a.radius;
  if(r<limit){a.x*=limit/(r||1);a.z*=limit/(r||1);}
  r=Math.hypot(a.x,a.z);limit=boundaryRadius-a.radius;
  if(r>limit){a.x*=limit/r;a.z*=limit/r;}
 }
 function resolve(){
  const list=[...actors.values()];
  for(let sweep=0;sweep<20;sweep++){
   let moved=false;
   for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
    const a=list[i],b=list[j];if(!a.active&&!b.active)continue;
    const dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz),minimum=a.radius+b.radius+.12;
    if(d>=minimum-1e-7)continue;
    const nx=d>1e-7?dx/d:1,nz=d>1e-7?dz/d:0,amount=minimum-d+.00001;
    const wa=a.active?(a.held?.1:1):0,wb=b.active?(b.held?.1:1):0;
    if(wa){a.x-=nx*amount*wa/(wa+wb);a.z-=nz*amount*wa/(wa+wb);constrain(a);}
    if(wb){b.x+=nx*amount*wb/(wa+wb);b.z+=nz*amount*wb/(wa+wb);constrain(b);}moved=true;
   }
   if(!moved)break;
  }
 }
 function foot(a){return{x:a.x+Math.sin(a.yaw)*.6,y:.23,z:a.z+Math.cos(a.yaw)*.6};}
 function head(a){return{x:a.x+Math.sin(a.yaw)*.13,y:2.63,z:a.z+Math.cos(a.yaw)*.13};}
 function chooseReceiver(g){
  const owner=actors.get(g.owner),candidates=[];
  for(const id of g.members){
   if(id===g.owner)continue;const other=actors.get(id),d=distance(owner,other);
   if(d<3.6||d>24||segmentDistance({x:0,z:0},owner,other)<centreRadius+.5)continue;
   const blocked=[...actors.values()].some(a=>a!==owner&&a!==other&&segmentDistance(a,owner,other)<a.radius+.38);
   if(blocked)continue;
   candidates.push({id,score:(g.counts.get(id)||0)*7+(id===g.previous?9:0)+d*.16});
  }
  candidates.sort((a,b)=>a.score-b.score||a.id.localeCompare(b.id));return candidates[0]?.id||null;
 }
 function startPass(g,fromHeader=false,reserved=null){
  const receiver=reserved||chooseReceiver(g);if(!receiver)return false;
  g.receiver=receiver;g.phase=fromHeader?'windup':'align';g.elapsed=0;g.fromHeader=fromHeader;
  // A lofted return is offered only when a subsequent outlet is available.
  g.toHead=!fromHeader&&g.members.length>=3&&g.turn%4===2;
  g.headerOutlet=g.toHead?chooseReceiver({...g,owner:receiver,previous:g.owner}):null;
  if(!g.headerOutlet)g.toHead=false;
  return true;
 }
 function release(g){
  const owner=actors.get(g.owner),receiver=actors.get(g.receiver),from=g.fromHeader?head(owner):foot(owner),target={...receiver,yaw:Math.atan2(from.x-receiver.x,from.z-receiver.z)},to=g.toHead?head(target):foot(target);
  const duration=clamp(distance(from,to)/8.5,.65,2.15);
  g.phase='flight';g.elapsed=0;g.flight={from,to,duration,arc:g.toHead?1.0:g.fromHeader?.65:.26};
  if(g.toHead)receiver.event={action:'header',start:time+duration-.55,duration:1.13};
  else receiver.event={action:'receive',start:time+duration-.3,duration:.55};
 }
 function updateBall(g){
  const a=actors.get(g.owner),b=g.ball;
  if(g.phase==='flight'||g.phase==='settle'){
   const f=g.flight,u=clamp(g.elapsed/f.duration,0,1);
   b.x=f.from.x+(f.to.x-f.from.x)*u;b.z=f.from.z+(f.to.z-f.from.z)*u;
   b.y=f.from.y+(f.to.y-f.from.y)*u+4*u*(1-u)*f.arc;
  }else{Object.assign(b,g.fromHeader&&g.phase==='windup'?head(a):foot(a));if(g.phase==='carry')b.y+=Math.sin(a.stride*TAU)**2*.09;}
  b.spin=time*6;
 }
 function step(dt){
  time+=dt;
  for(const a of actors.values()){a.held=false;a.face=null;}
  for(const g of groups){
   const a=actors.get(g.owner),b=actors.get(g.receiver);
   if(g.phase==='align'||g.phase==='windup'){a.held=true;b.held=true;a.face=b;b.face=a;}
   if(g.phase==='settle')a.held=true;
   if(g.phase==='flight'){b.held=true;b.face=g.flight.from;if(a.event&&time-a.event.start<a.event.duration){a.held=true;a.face=b;}}
   if(g.toHead&&g.headerOutlet&&g.receiver){const outlet=actors.get(g.headerOutlet);outlet.held=true;outlet.face=actors.get(g.receiver);}
  }
  const list=[...actors.values()];
  for(const a of list){
   if(!a.active)continue;a.oldX=a.x;a.oldZ=a.z;
   const phase=time*(.48+a.seed*.13)+a.seed*TAU,warm=smooth(time/1.7),radial=Math.atan2(a.home.x,a.home.z),radius=3.4+a.seed*.9;
   const u=Math.sin(phase)*radius*warm,v=Math.sin(phase*1.0+Math.PI/2)*2.6*warm;
   const tx=a.home.x+Math.sin(radial)*u+Math.cos(radial)*v,tz=a.home.z+Math.cos(radial)*u-Math.sin(radial)*v;
   let vx=(tx-a.x)*1.7,vz=(tz-a.z)*1.7;
   const desiredSpeed=Math.hypot(vx,vz),maximum=2.15+a.seed*.6;
   if(desiredSpeed>maximum){vx*=maximum/desiredSpeed;vz*=maximum/desiredSpeed;}
   if(a.held){vx=vz=0;a.vx=a.vz=0;}
   else for(const b of list){
    if(a===b)continue;const dx=a.x-b.x,dz=a.z-b.z,d=Math.hypot(dx,dz),safe=a.radius+b.radius+.55;
    if(d>8)continue;
    const rvx=vx-b.vx,rvz=vz-b.vz,tt=clamp(-(dx*rvx+dz*rvz)/(rvx*rvx+rvz*rvz||1),0,1.05),px=dx+rvx*tt,pz=dz+rvz*tt,pd=Math.hypot(px,pz);
    if(pd<safe){const nx=(pd>.1?px:dx)/(pd>.1?pd:d||1),nz=(pd>.1?pz:dz)/(pd>.1?pd:d||1),force=(safe-pd)*2.8;vx+=nx*force;vz+=nz*force;}
   }
   const r=Math.hypot(a.x,a.z),safe=centreRadius+a.radius+1;
   if(r<safe&&!a.held){vx+=a.x/r*(safe-r)*4;vz+=a.z/r*(safe-r)*4;}
   const speed=Math.hypot(vx,vz);if(speed>maximum){vx*=maximum/speed;vz*=maximum/speed;}
   const ax=vx-a.vx,az=vz-a.vz,acceleration=Math.hypot(ax,az),factor=acceleration?Math.min(1,dt*5.8/acceleration):0;
   a.vx+=ax*factor;a.vz+=az*factor;a.x+=a.vx*dt;a.z+=a.vz*dt;constrain(a);
  }
  resolve();
  for(const a of list){
   if(!a.active)continue;const dx=a.x-a.oldX,dz=a.z-a.oldZ,travel=Math.hypot(dx,dz);
   a.vx=dx/dt;a.vz=dz/dt;a.distance+=travel;a.speed+=(travel/dt-a.speed)*(1-Math.exp(-dt*10));a.stride+=travel/2.45;
   const desired=a.face?Math.atan2(a.face.x-a.x,a.face.z-a.z):travel>.001?Math.atan2(dx,dz):a.yaw;
   a.yaw+=clamp(angleDelta(desired,a.yaw),-dt*3.4,dt*3.4);
   if(a.event&&time>a.event.start+a.event.duration)a.event=null;
  }
  for(const g of groups){
   g.elapsed+=dt;
   if(g.phase==='carry'&&g.elapsed>=g.wait){if(!startPass(g)){g.elapsed=0;g.wait=.6;}}
   else if(g.phase==='align'){
    const a=actors.get(g.owner),b=actors.get(g.receiver),angle=Math.atan2(b.x-a.x,b.z-a.z);
    if(Math.abs(angleDelta(angle,a.yaw))<.14&&Math.abs(angleDelta(angle+Math.PI,b.yaw))<.14&&a.speed<.14&&b.speed<.14){g.phase='windup';g.elapsed=0;a.event={action:'pass',start:time,duration:1.15};}
   }
   else if(g.phase==='windup'&&g.elapsed>=(g.fromHeader?0:.5))release(g);
   else if(g.phase==='settle'&&g.elapsed>=g.flight.duration){g.phase='carry';g.elapsed=0;}
   else if(g.phase==='flight'&&g.elapsed>=g.flight.duration){
    g.previous=g.owner;g.owner=g.receiver;g.receiver=null;g.counts.set(g.owner,g.counts.get(g.owner)+1);passes++;g.turn++;
    const receivedHeader=g.toHead,outlet=g.headerOutlet;g.phase='carry';g.elapsed=0;g.wait=.9+hash(g.owner)*.7;g.fromHeader=false;
    if(receivedHeader){headers++;if(!startPass(g,true,outlet)){g.wait=.65;g.phase='settle';g.flight={from:head(actors.get(g.owner)),to:foot(actors.get(g.owner)),duration:.5,arc:.15};}}
   }
   updateBall(g);
  }
 }
 return{actors,get groups(){return groups;},configure,reset,
  advance(seconds){accumulator+=clamp(seconds,0,.1);while(accumulator>=STEP){step(STEP);accumulator-=STEP;}},
  animation(id){const a=actors.get(id),event=a.event&&time>=a.event.start?a.event:null;return{stride:a.stride,speed:a.speed,action:event?.action||'run',progress:event?clamp((time-event.start)/event.duration,0,1):0};},
  getState(){return{time,activeIds:[...activeIds],passes,headers,groups:groups.length,distance:[...actors.values()].reduce((s,a)=>s+a.distance,0)};}
 };
}

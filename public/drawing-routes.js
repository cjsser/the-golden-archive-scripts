// Match membership is sourced. These repeating scores are spatial interpretations,
// never measured historical pass events.
export function drawingSeed(text){let n=2166136261;for(const c of text)n=Math.imul(n^c.charCodeAt(0),16777619);return n>>>0;}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const towards=(a,b,r=.72,side=0)=>{const d=distance(a,b)||1,dx=(b.x-a.x)/d,dz=(b.z-a.z)/d;return{x:a.x+dx*r+dz*side,y:.25,z:a.z+dz*r-dx*side,playerId:a.id};};
function supportPositions(match,positions){
 const occupied=[...positions],out=[];
 for(const p of match.supportingPlayers||[]){
  const anchor=positions.find(a=>match.participants.some(m=>m.playerId===a.id&&m.team===p.team));if(!anchor)continue;
  let best=null,score=-Infinity;const seed=drawingSeed(match.id+p.id);
  for(let i=0;i<120;i++){
   const angle=i/120*Math.PI*2+(seed%628)/100,radius=clamp(Math.hypot(anchor.x,anchor.z)+7,14,40),candidate={...p,x:Math.cos(angle)*radius,y:0,z:Math.sin(angle)*radius,support:true};
   const nearest=Math.min(...occupied.map(o=>distance(o,candidate))),travel=distance(anchor,candidate),s=nearest-Math.abs(travel-23)*.25;
   if(nearest>=3.2&&travel>=11&&s>score){score=s;best=candidate;}
  }
  if(!best)throw Error(`No clear passing position for ${p.name}`);out.push(best);occupied.push(best);
 }
 return out;
}
function passingWalk(members,match){
 if(members.length<2)return[];
 const forbidden=(match.nonConcurrentPairs||[]).map(pair=>new Set(pair));
 const verified=match.allowedPassingPairs?.map(pair=>new Set(pair));
 const allowed=(a,b)=>a.id!==b.id&&!forbidden.some(pair=>pair.has(a.id)&&pair.has(b.id))&&(!verified||verified.some(pair=>pair.has(a.id)&&pair.has(b.id)));
 // Prefer long exchanges, including distant rings, rather than only neighbours.
 const remaining=[...members].sort((a,b)=>drawingSeed(match.id+a.id)-drawingSeed(match.id+b.id)),order=[remaining.shift()];
 while(remaining.length){remaining.sort((a,b)=>distance(order.at(-1),b)-distance(order.at(-1),a));order.push(remaining.shift());}
 const walk=[order[0]];
 for(const target of [...order.slice(1),order[0]]){
  const from=walk.at(-1);if(allowed(from,target)){walk.push(target);continue;}
  const queue=[[from]],seen=new Set([from.id]);let found=null;
  while(queue.length&&!found){const path=queue.shift();for(const next of members){if(!allowed(path.at(-1),next)||seen.has(next.id))continue;const extended=[...path,next];if(next.id===target.id){found=extended;break;}seen.add(next.id);queue.push(extended);}}
  if(!found)throw Error(`No concurrent teammate route in ${match.id}`);walk.push(...found.slice(1));
 }
 return walk.slice(0,-1);
}
function flightPath(from,to,positions,seed=0){
 const dx=to.x-from.x,dz=to.z-from.z,d2=dx*dx+dz*dz,length=Math.sqrt(d2),threats=[];
 const closest=p=>{const u=clamp(((p.x-from.x)*dx+(p.z-from.z)*dz)/d2,0,1);return{u,d:Math.hypot(from.x+u*dx-p.x,from.z+u*dz-p.z)};};
 const obstacles=[{x:0,z:0,radius:2.8,height:4.8},...positions.filter(p=>p.id!==from.playerId&&p.id!==to.playerId).map(p=>({...p,radius:1.65,height:3.6}))];
 for(const p of obstacles){const q=closest(p);if(q.d<p.radius&&q.u>0&&q.u<1){const half=Math.sqrt(p.radius*p.radius-q.d*q.d)/length;threats.push({enter:q.u-half,exit:q.u+half,height:p.height});}}
 const point=(u,y)=>({x:from.x+dx*u,y,z:from.z+dz*u,playerId:from.playerId,kind:'flight'});
 if(!threats.length)return[from,point(.5,(length>22?1.65:.55)+(seed%53)*.005),to];
 const rise=clamp(Math.min(...threats.map(t=>t.enter))-.02,.015,.45),fall=clamp(Math.max(...threats.map(t=>t.exit))+.02,.55,.985),height=Math.max(...threats.map(t=>t.height))+(seed%53)*.005;
 // A straight-sided loft has a clear horizontal span over obstacles; it does
 // not snake around the trophy or turn into a self-dribbling route.
 return[from,point(rise,height),point(fall,height),to];
}
export function buildMatchDrawing(match,positions){
 const seed=drawingSeed(match.id),radius=.58+(seed%23)*.009,side=.08+(seed%17)*.007;
 const supports=supportPositions(match,positions),all=[...positions,...supports],byId=new Map(all.map(p=>[p.id,p])),circuits=[];
 for(const team of['home','away']){
  const ids=[...match.participants.filter(p=>p.team===team).map(p=>p.playerId),...supports.filter(p=>p.team===team).map(p=>p.id)];
  const members=ids.map(id=>byId.get(id)).filter(Boolean);if(!members.length)continue;
  const order=passingWalk(members,match);if(!order.length)continue; // Never invent self-passing.
  const nodes=[],segments=[];
  order.forEach((p,i)=>{
   const previous=order[(i+order.length-1)%order.length],next=order[(i+1)%order.length];
   const receive={...towards(p,previous,radius,side),kind:'receive'},release={...towards(p,next,radius,-side),kind:'release'};nodes.push(receive,release);
   segments.push({from:receive,to:release,pass:false,passerId:p.id,receiverId:p.id,passFrom:receive,passTo:release,duration:.78,flightElapsed:0,flightDuration:.78,kind:'control'});
   const arrival={...towards(next,p,radius,side),kind:'receive'},path=flightPath(release,arrival,all,seed),flightDuration=clamp(distance(release,arrival)/9,1.7,8),nextRelease=towards(next,order[(i+2)%order.length],radius,-side);
   for(let j=0;j<path.length-1;j++)segments.push({from:path[j],to:path[j+1],pass:true,passerId:p.id,receiverId:next.id,passFrom:release,passTo:arrival,nextRelease,passStart:j===0,passEnd:j===path.length-2,duration:flightDuration*distance(path[j],path[j+1])/distance(release,arrival),flightDuration,flightElapsed:flightDuration*distance(release,path[j])/distance(release,arrival),kind:'flight'});
  });
  circuits.push({team,members:members.map(p=>p.id),nodes,segments,duration:segments.reduce((s,p)=>s+p.duration,0)});
 }
 return{matchId:match.id,circuits,supports,participants:match.participants.map(p=>p.playerId),segments:circuits.flatMap(c=>c.segments),basis:'interpretive'};
}
export function sampleCircuit(circuit,time){
 let local=((time%circuit.duration)+circuit.duration)%circuit.duration,elapsed=0;
 for(let i=0;i<circuit.segments.length;i++){const s=circuit.segments[i];if(local<s.duration||i===circuit.segments.length-1){const progress=local/s.duration;return{...s,index:i,progress,flightProgress:(s.flightElapsed+local)/s.flightDuration,elapsed,x:s.from.x+(s.to.x-s.from.x)*progress,y:s.from.y+(s.to.y-s.from.y)*progress,z:s.from.z+(s.to.z-s.from.z)*progress};}local-=s.duration;elapsed+=s.duration;}
}
export function drawingSvg(drawing,{size=240,padding=22,overview=false}={}){
 const nodes=drawing.circuits.flatMap(c=>c.nodes);if(!nodes.length)return'';
 // Oblique projection records the airborne straight-line score as well.
 const project=p=>({x:p.x,z:p.z-p.y*.7}),drawn=drawing.segments.flatMap(s=>[project(s.from),project(s.to)]);
 let minX=Math.min(...drawn.map(p=>p.x)),maxX=Math.max(...drawn.map(p=>p.x)),minZ=Math.min(...drawn.map(p=>p.z)),maxZ=Math.max(...drawn.map(p=>p.z));if(overview){minX=minZ=-44;maxX=maxZ=44;}
 const span=Math.max(maxX-minX,maxZ-minZ,3),scale=(size-padding*2)/span,cx=(minX+maxX)/2,cz=(minZ+maxZ)/2;
 const xy=raw=>{const p=project(raw);return`${(size/2+(p.x-cx)*scale).toFixed(2)},${(size/2+(p.z-cz)*scale).toFixed(2)}`;};
 return `<svg viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g fill="none" stroke="#fff" stroke-width=".8" stroke-linejoin="miter">${drawing.circuits.map(c=>`<polyline points="${[c.segments[0].from,...c.segments.map(s=>s.to)].map(xy).join(' ')}"/>`).join('')}</g><g fill="#fff">${drawing.circuits.flatMap(c=>c.nodes.filter(n=>n.kind==='receive')).map(p=>{const[x,y]=xy(p).split(',');return`<circle cx="${x}" cy="${y}" r="1.7"/>`;}).join('')}</g></svg>`;
}

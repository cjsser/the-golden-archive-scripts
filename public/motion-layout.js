// The new layers share the original museum's fixed first-award-decade positions.
export function museumPositions(players){
 const groups=new Map();
 for(const p of players){const d=Math.floor(p.years[0]/10)*10;if(!groups.has(d))groups.set(d,[]);groups.get(d).push(p);}
 const positions=[];
 for(const [decade,list] of groups)list.forEach((p,i)=>{
  const radius=7+(decade-1950)/10*5,angle=i/list.length*Math.PI*2+(decade-1950)*.031;
  positions.push({id:p.id,decade,index:i,x:Math.sin(angle)*radius,y:0,z:Math.cos(angle)*radius,angle});
 });
 return positions;
}

// Groups are local, so an intensity increase grows the selected scene outwards.
export function interactionGroups(activeIds,positions,maxSize=7){
 const byId=new Map(positions.map(p=>[p.id,p])),remaining=new Set(activeIds),groups=[];
 while(remaining.size){
  const id=remaining.values().next().value,origin=byId.get(id);
  const members=[...remaining].filter(id=>byId.has(id)).sort((a,b)=>{
   const p=byId.get(a),q=byId.get(b);
   return Math.hypot(p.x-origin.x,p.z-origin.z)-Math.hypot(q.x-origin.x,q.z-origin.z)||a.localeCompare(b);
  }).slice(0,maxSize);
  if(!members.length)break;
  groups.push(members);members.forEach(id=>remaining.delete(id));
 }
 return groups;
}

// Every action finishes at its resting pose before the next one begins.
// Scheduling by clip duration avoids cutting a jump or kick in mid-motion.
export function motionCycleSample(actions,clips,time,fps=30){
 const durations=actions.map(action=>Math.max(1/fps,((clips[action.id]?.frames?.length||2)-1)/(clips[action.id]?.fps||fps)));
 const total=durations.reduce((sum,d)=>sum+d,0);
 let seconds=((time%total)+total)%total;
 for(let i=0;i<durations.length;i++){
  if(seconds<durations[i]||i===durations.length-1)return{action:i,time:seconds};
  seconds-=durations[i];
 }
 return{action:0,time:0};
}

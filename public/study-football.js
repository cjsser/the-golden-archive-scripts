import * as THREE from 'three';

// A complete spherical shell with spherical pentagon/hexagon panels. The ball
// is independent of the player's skinning and is never scaled during a kick.
export function createRoundStudyFootball(radius,{kind='mesh',pointMaterial=null}={}){
 const ico=new THREE.IcosahedronGeometry(1,0),unique=[],faces=[];
 for(let i=0;i<ico.attributes.position.count;i+=3){const face=[];for(let k=0;k<3;k++){const p=new THREE.Vector3().fromBufferAttribute(ico.attributes.position,i+k).normalize();let j=unique.findIndex(q=>q.distanceToSquared(p)<1e-8);if(j<0){j=unique.length;unique.push(p);}face.push(j);}faces.push(face);}ico.dispose();
 const neighbours=unique.map(()=>new Set());for(const f of faces)for(let i=0;i<3;i++){neighbours[f[i]].add(f[(i+1)%3]);neighbours[f[i]].add(f[(i+2)%3]);}
 const edge=(a,b)=>unique[a].clone().multiplyScalar(2).add(unique[b]).normalize();
 const panels=[];
 function panel(vertices,dark){const centre=vertices.reduce((p,v)=>p.add(v),new THREE.Vector3()).normalize(),x=vertices[0].clone().addScaledVector(centre,-vertices[0].dot(centre)).normalize(),y=new THREE.Vector3().crossVectors(centre,x);vertices.sort((a,b)=>Math.atan2(a.dot(y),a.dot(x))-Math.atan2(b.dot(y),b.dot(x)));panels.push({centre,dark,vertices:vertices.map(v=>centre.clone().lerp(v,.984).normalize())});}
 unique.forEach((_,i)=>panel([...neighbours[i]].map(j=>edge(i,j)),true));for(const[a,b,c]of faces)panel([edge(a,b),edge(b,a),edge(b,c),edge(c,b),edge(c,a),edge(a,c)],false);
 if(kind==='points'){
  const positions=[],colours=[],count=3000;
  for(let i=0;i<count;i++){const y=1-2*(i+.5)/count,r=Math.sqrt(1-y*y),a=i*Math.PI*(3-Math.sqrt(5)),p=new THREE.Vector3(Math.cos(a)*r,y,Math.sin(a)*r);let tone=.34;
   for(const panel of panels){const inside=panel.vertices.every((v,j)=>new THREE.Vector3().crossVectors(v,panel.vertices[(j+1)%panel.vertices.length]).dot(p)>=-1e-7);if(inside){tone=panel.dark?.035:.88;break;}}
   positions.push(...p.multiplyScalar(radius).toArray());colours.push(tone,tone,tone);
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
  const material=pointMaterial?pointMaterial.clone():new THREE.PointsMaterial({size:.012,vertexColors:true});if(pointMaterial){material.onBeforeCompile=pointMaterial.onBeforeCompile;material.customProgramCacheKey=pointMaterial.customProgramCacheKey;}return new THREE.Points(geometry,material);
 }
 const group=new THREE.Group(),geometry=new THREE.BufferGeometry(),positions=[],normals=[],colours=[];
 function triangle(a,b,c,level,tone){if(level){const ab=a.clone().add(b).normalize(),bc=b.clone().add(c).normalize(),ca=c.clone().add(a).normalize();triangle(a,ab,ca,level-1,tone);triangle(ab,b,bc,level-1,tone);triangle(ca,bc,c,level-1,tone);triangle(ab,bc,ca,level-1,tone);return;}for(const p of[a,b,c]){positions.push(...p.clone().multiplyScalar(radius*1.001).toArray());normals.push(...p.toArray());colours.push(tone,tone,tone);}}
 for(const p of panels)for(let i=0;i<p.vertices.length;i++)triangle(p.centre,p.vertices[i],p.vertices[(i+1)%p.vertices.length],3,p.dark?.025:.9);
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
 group.add(new THREE.Mesh(new THREE.SphereGeometry(radius,64,40),new THREE.MeshStandardMaterial({color:0x777777,roughness:.63})),new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.57,metalness:0})));
 group.name='Round football / rigid spherical panels';return group;
}

const contactCache=new Map();
export async function loadBootContacts(playerId){
 if(!contactCache.has(playerId))contactCache.set(playerId,fetch(`/motion/football-contact-v1/${playerId}.json`).then(r=>{if(!r.ok)throw Error('The boot contact data could not load.');return r.json();}).then(data=>({playerId:data.playerId,boots:data.boots.map(b=>({...b,positions:new Float32Array(b.positions),indices:new Uint8Array(b.indices),weights:new Float32Array(b.weights)}))})).catch(e=>{contactCache.delete(playerId);throw e;}));
 return contactCache.get(playerId);
}
export function skinBoot(boot,state,out=new Float32Array(boot.positions.length)){
 const p=boot.positions,si=boot.indices,sw=boot.weights,real=state.real,dual=state.dual;
 for(let j=0;j<p.length/3;j++){
  const o=j*4,ref=si[o]*4;let rx=0,ry=0,rz=0,rw=0,dx=0,dy=0,dz=0,dw=0;
  for(let k=0;k<4;k++){const n=si[o+k]*4,w=sw[o+k]*(real[ref]*real[n]+real[ref+1]*real[n+1]+real[ref+2]*real[n+2]+real[ref+3]*real[n+3]<0?-1:1);rx+=real[n]*w;ry+=real[n+1]*w;rz+=real[n+2]*w;rw+=real[n+3]*w;dx+=dual[n]*w;dy+=dual[n+1]*w;dz+=dual[n+2]*w;dw+=dual[n+3]*w;}
  const len=Math.hypot(rx,ry,rz,rw);rx/=len;ry/=len;rz/=len;rw/=len;dx/=len;dy/=len;dz/=len;dw/=len;const dot=rx*dx+ry*dy+rz*dz+rw*dw;dx-=rx*dot;dy-=ry*dot;dz-=rz*dot;dw-=rw*dot;
  const n=j*3,x=p[n],y=p[n+1],z=p[n+2],cx=ry*z-rz*y+rw*x,cy=rz*x-rx*z+rw*y,cz=rx*y-ry*x+rw*z;
  out[n]=x+2*(ry*cz-rz*cy)+2*(rw*dx-dw*rx+ry*dz-rz*dy);out[n+1]=y+2*(rz*cx-rx*cz)+2*(rw*dy-dw*ry+rz*dx-rx*dz);out[n+2]=z+2*(rx*cy-ry*cx)+2*(rw*dz-dw*rz+rx*dy-ry*dx);
 }
 return out;
}
export function bootFrontPoint(points,forward,target=new THREE.Vector3()){
 let best=-Infinity;for(let i=0;i<points.length;i+=3){const d=points[i]*forward.x+points[i+1]*forward.y+points[i+2]*forward.z;if(d>best){best=d;target.fromArray(points,i);}}return target;
}
export function keepFootballAhead(ball,bootArrays,radius,forward,margin){
 const safe=radius+margin,safe2=safe*safe;let shift=0;
 for(const points of bootArrays)for(let i=0;i<points.length;i+=3){const x=points[i]-ball.x,y=points[i+1]-ball.y,z=points[i+2]-ball.z,along=x*forward.x+y*forward.y+z*forward.z,perpendicular=x*x+y*y+z*z-along*along;if(perpendicular<safe2)shift=Math.max(shift,along+Math.sqrt(Math.max(0,safe2-perpendicular)));}
 if(shift>0)ball.addScaledVector(forward,shift);return ball;
}

import * as THREE from 'three';

export function addDraftingArchitecture(scene){
 const p=[];const line=(a,b)=>p.push(...a,...b),radius=46;
 for(let i=0;i<48;i++){
  const a=i/48*Math.PI*2,x=Math.cos(a)*radius,z=Math.sin(a)*radius;
  for(const dx of[-.27,.27])for(const dz of[-.27,.27])line([x+dx,0,z+dz],[x+dx,12,z+dz]);
  line([x-.27,12,z-.27],[x+.27,12,z-.27]);line([x+.27,12,z-.27],[x+.27,12,z+.27]);
  line([x+.27,12,z+.27],[x-.27,12,z+.27]);line([x-.27,12,z+.27],[x-.27,12,z-.27]);
 }
 for(const y of[0,11.5,12])for(let i=0;i<144;i++){const a=i/144*Math.PI*2,b=(i+1)/144*Math.PI*2;line([Math.cos(a)*radius,y,Math.sin(a)*radius],[Math.cos(b)*radius,y,Math.sin(b)*radius]);}
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));const obj=new THREE.LineSegments(geo,new THREE.LineBasicMaterial({color:0xffffff,transparent:true,opacity:.14,depthWrite:false,toneMapped:false}));obj.name='White architectural framework';scene.add(obj);return obj;
}
export function monochromeObject(root){
 root.updateMatrixWorld(true);const inverse=new THREE.Matrix4().copy(root.matrixWorld).invert(),meshes=[],coordinates=[],matrix=new THREE.Matrix4(),instance=new THREE.Matrix4(),v=new THREE.Vector3();root.traverse(o=>{if(o.isMesh)meshes.push(o);});
 const mineralBounds=new THREE.Box3();
 const materials=new Set(),textures=new Set(),geometries=new Set();
 for(const o of meshes){
  const mineral=/pyrite|shadowed natural matrix/i.test(o.name+' '+(o.parent?.name||''));
  const edges=new THREE.EdgesGeometry(o.geometry,24),attr=edges.attributes.position;matrix.multiplyMatrices(inverse,o.matrixWorld);
  for(let i=0;i<(o.isInstancedMesh?o.count:1);i++){let transform=matrix;if(o.isInstancedMesh){o.getMatrixAt(i,instance);transform=new THREE.Matrix4().multiplyMatrices(matrix,instance);}for(let j=0;j<attr.count;j++){v.fromBufferAttribute(attr,j).applyMatrix4(transform);if(mineral)mineralBounds.expandByPoint(v);else coordinates.push(v.x,v.y,v.z);}}
  edges.dispose();geometries.add(o.geometry);for(const m of(Array.isArray(o.material)?o.material:[o.material])){materials.add(m);for(const value of Object.values(m))if(value?.isTexture)textures.add(value);}o.removeFromParent();
 }
 if(!mineralBounds.isEmpty()){
  const size=mineralBounds.getSize(new THREE.Vector3()),center=mineralBounds.getCenter(new THREE.Vector3());
  // Thousands of tiny crystal edges became a white solid at museum scale.
  // Draw a deliberately open mineral scaffold with visible space between stones.
  addStoneContours(coordinates,{radius:size.x*.46,depth:size.z*.46,height:size.y,bottom:mineralBounds.min.y,x:center.x,z:center.z,rows:3,count:18,taper:.45});
 }
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(coordinates,3));root.add(new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color:0xffffff,transparent:true,opacity:.3,depthWrite:false,toneMapped:false})));
 textures.forEach(t=>t.dispose());materials.forEach(m=>m.dispose());geometries.forEach(g=>g.dispose());return root;
}
function addStoneContours(out,{radius,depth=radius,height,bottom=0,x=0,z=0,rows=3,count=24,taper=0}){
 const cube=new THREE.EdgesGeometry(new THREE.BoxGeometry(1,1,1)),attr=cube.attributes.position,matrix=new THREE.Matrix4(),q=new THREE.Quaternion(),p=new THREE.Vector3();
 for(let row=0;row<rows;row++)for(let i=0;i<count;i++){
  const a=(i+(row%2)*.5)/count*Math.PI*2,level=(row+.5)/rows,shrink=1-taper*level;
  q.setFromEuler(new THREE.Euler(Math.sin(i*7+row)*.13,a,Math.cos(i*3+row)*.12));
  matrix.compose(new THREE.Vector3(x+Math.sin(a)*radius*shrink,bottom+height*level,z+Math.cos(a)*depth*shrink),q,new THREE.Vector3(radius*Math.PI*1.35/count,height/rows*.68,depth*.13));
  for(let j=0;j<attr.count;j++){p.fromBufferAttribute(attr,j).applyMatrix4(matrix);out.push(p.x,p.y,p.z);}
 }
 cube.dispose();
}
export function createDrawingPedestal(){
 const points=[],radius=1.65;for(const y of[.05,.94])for(let i=0;i<64;i++){const a=i/64*Math.PI*2,b=(i+1)/64*Math.PI*2;points.push(Math.sin(a)*radius,y,Math.cos(a)*radius,Math.sin(b)*radius,y,Math.cos(b)*radius);}
 for(let i=0;i<12;i++){const a=i/12*Math.PI*2;points.push(Math.sin(a)*radius,.05,Math.cos(a)*radius,Math.sin(a)*radius,.94,Math.cos(a)*radius);}
 addStoneContours(points,{radius:1.67,height:.86,bottom:.07,rows:3,count:24});
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
 const root=new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color:0xffffff,transparent:true,opacity:.42,depthWrite:false,toneMapped:false}));root.name='Trophy pedestal / open white stone contours';return root;
}
export function whiteName(text,width=3.3){
 const canvas=document.createElement('canvas');canvas.width=768;canvas.height=150;const c=canvas.getContext('2d');c.fillStyle='#fff';let size=40;c.font=size+'px Arial';while(c.measureText(text).width>720&&size>22){size--;c.font=size+'px Arial';}c.textAlign='center';c.fillText(text,384,70);const tex=new THREE.CanvasTexture(canvas);const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false,toneMapped:false}));sprite.scale.set(width,width*150/768,1);return sprite;
}

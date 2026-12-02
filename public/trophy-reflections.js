import * as THREE from 'three';

// A reflection-only gallery: crisp window frames and dark architecture reveal
// the curvature of polished gold. It does not change the exhibition lighting.
export function createTrophyReflections(renderer){
 const room=new THREE.Scene();room.background=new THREE.Color(0x696157);
 const resources=[];
 function panel(width,height,position,color,target=[0,0,0]){
  const geometry=new THREE.PlaneGeometry(width,height),material=new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide});
  const mesh=new THREE.Mesh(geometry,material);mesh.position.set(...position);mesh.lookAt(...target);room.add(mesh);resources.push(geometry,material);return mesh;
 }
 panel(24,24,[0,-3,0],new THREE.Color(.18,.16,.12));
 panel(20,16,[0,6,0],new THREE.Color(.7,.72,.78));
 panel(18,10,[0,1,-10],new THREE.Color(.25,.23,.20));
 panel(18,10,[-9,1,0],new THREE.Color(.36,.33,.28));
 panel(18,10,[9,1,0],new THREE.Color(.16,.17,.19));
 // Four broad gallery windows, broken into panes instead of round highlights.
 for(const x of [-5.1,-1.7,1.7,5.1]){
  panel(2.7,4.2,[x,1.4,9],new THREE.Color(2.8,2.7,2.5),[x,1.4,0]);
  panel(.065,4.25,[x,1.4,8.97],0x1b1b19,[x,1.4,0]);
  panel(2.7,.065,[x,1.55,8.96],0x1b1b19,[x,1.55,0]);
 }
 panel(1.1,5.5,[-8.9,1.2,2.4],new THREE.Color(4.2,4,3.7),[0,1.2,2.4]);
 panel(2.4,3.1,[8.9,1.5,-3.4],new THREE.Color(1.7,1.9,2.3),[0,1.5,-3.4]);
 panel(6,1.4,[0,5.9,1],new THREE.Color(2.8,2.85,3.0),[0,0,1]);
 panel(4.5,1.3,[1,-2.9,4],new THREE.Color(.12,.028,.015),[1,2,4]);
 const generator=new THREE.PMREMGenerator(renderer);
 const map=generator.fromScene(room,0,.1,40,{size:512});
 generator.dispose();resources.forEach(resource=>resource.dispose());
 return map;
}

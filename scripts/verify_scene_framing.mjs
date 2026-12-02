// Real Three.js geometry and raycasting; no WebGL/browser playback claim.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {exhibitBounds,frameDistance} from '../public/scene-framing.js';
const root=new URL('../',import.meta.url), checks=[];
function check(name,ok){assert.ok(ok,name);checks.push({name,passed:true});console.log('PASS '+name);}
function verifyFrame(object,label){
 const bounds=exhibitBounds(object);
 for(const aspect of [.55,1,1.8]){
  const camera=new THREE.PerspectiveCamera(38,aspect,.05,300);
  camera.position.copy(bounds.center).add(new THREE.Vector3(.6,.25,4.8).normalize().multiplyScalar(frameDistance(bounds.radius,38,aspect)));
  camera.lookAt(bounds.center);camera.updateMatrixWorld(true);
  const corners=[];for(const x of [bounds.box.min.x,bounds.box.max.x])for(const y of [bounds.box.min.y,bounds.box.max.y])for(const z of [bounds.box.min.z,bounds.box.max.z])corners.push(new THREE.Vector3(x,y,z).project(camera));
  check(label+' fits viewport '+aspect,corners.every(p=>Math.abs(p.x)<1&&Math.abs(p.y)<1&&p.z>-1&&p.z<1));
 }
 return bounds;
}
const wide=new THREE.Mesh(new THREE.BoxGeometry(8,2.8,.6));wide.position.y=2.1;
const bounds=verifyFrame(wide,'Wide action pose');
const target=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial({visible:false}));target.position.copy(bounds.center);target.scale.copy(bounds.size).addScalar(.12);target.updateMatrixWorld(true);
const ray=new THREE.Raycaster(new THREE.Vector3(3.7,2.1,10),new THREE.Vector3(0,0,-1));
check('Wide pose remains selectable beyond the old 2-unit target',ray.intersectObject(target).length>0);
const loader=new GLTFLoader();
for(const id of ['lionel-messi','bobby-charlton']){
 const buffer=await fs.readFile(new URL('public/models/sculptures/'+id+'/museum.glb',root));
 const gltf=await loader.parseAsync(buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength),'');
 const original=exhibitBounds(gltf.scene);gltf.scene.position.sub(original.center);
 const object=new THREE.Group();object.add(gltf.scene);object.scale.setScalar(2.8/original.size.y);
 verifyFrame(object,id+' installed sculpture');
}
await fs.writeFile(new URL('research/scene-framing-verification.json',root),JSON.stringify({checkedAt:new Date().toISOString(),scope:'Real geometry, projection and raycast tests; native view separately inspected',checks,passed:checks.length,total:checks.length},null,2));

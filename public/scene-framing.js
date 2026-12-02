import * as THREE from 'three';

// Bounds are measured before attaching an exhibit to its rotated museum group.
export function exhibitBounds(object) {
 object.updateMatrixWorld(true);
 const box=new THREE.Box3().setFromObject(object);
 return {box,center:box.getCenter(new THREE.Vector3()),size:box.getSize(new THREE.Vector3()),radius:box.getBoundingSphere(new THREE.Sphere()).radius};
}

export function frameDistance(radius,verticalFov,aspect,padding=1.12) {
 const vertical=THREE.MathUtils.degToRad(verticalFov)/2;
 const horizontal=Math.atan(Math.tan(vertical)*Math.max(aspect,.1));
 return Math.max(.5,radius)*padding/Math.sin(Math.min(vertical,horizontal));
}

export function frameBoxDistance(bounds,direction,verticalFov,aspect,padding=1.08){
 const right=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),direction).normalize(),up=new THREE.Vector3().crossVectors(direction,right),tanY=Math.tan(THREE.MathUtils.degToRad(verticalFov/2)),tanX=tanY*Math.max(aspect,.1);let distance=0;
 for(const x of[bounds.box.min.x,bounds.box.max.x])for(const y of[bounds.box.min.y,bounds.box.max.y])for(const z of[bounds.box.min.z,bounds.box.max.z]){const delta=new THREE.Vector3(x,y,z).sub(bounds.center);distance=Math.max(distance,delta.dot(direction)+Math.max(Math.abs(delta.dot(right))/tanX,Math.abs(delta.dot(up))/tanY)*padding);}
 return Math.max(1.2,distance);
}

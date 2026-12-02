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
